import type { Prisma } from "@prisma/client";
import {
  ASSIGNABLE_ROLES,
  ROLE_LABELS,
  academicPeriodLabel,
  type RoleName,
  type SemesterTerm,
} from "@campus-resolve/shared";
import { prisma } from "../../lib/prisma";
import { clock } from "../../config/clock";
import { getConfig } from "../../config/env";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors";
import { paginate, type PaginationOptions } from "../../lib/pagination";
import { generateToken, hashPassword, hashToken } from "../../lib/crypto";
import { queueNotification } from "../notifications/notification.service";
import { normalizeEmail } from "@campus-resolve/shared";
import type { AuthContext } from "../auth/auth.types";

export interface RequestMeta {
  ipAddress?: string | undefined;
  userAgent?: string | undefined;
}

/**
 * A super administrator's account can only be managed by another super
 * administrator. Without this check an ADMIN can reset the password of a
 * super administrator, revoke their sessions and take over the role.
 */
export function assertCanManageUser(
  auth: AuthContext,
  target: { roles: Array<{ role: { name: string } }> },
): void {
  const isSuperAdmin = target.roles.some(
    (entry) => entry.role.name === "SUPER_ADMIN",
  );
  if (isSuperAdmin && !auth.roles.includes("SUPER_ADMIN")) {
    throw forbidden(
      "Only a super administrator can manage a super administrator.",
    );
  }
}

/** Writes an audit record for a privileged action (PRD §19). */
export async function writeAudit(
  auth: AuthContext,
  action: string,
  entityType: string,
  entityId?: string | null | undefined,
  metadata?: Prisma.InputJsonValue | undefined,
  meta?: RequestMeta,
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorId: auth.userId,
      action,
      entityType,
      entityId: entityId ?? null,
      metadata: metadata ?? undefined,
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent?.slice(0, 255) ?? null,
    },
  });
}

export interface ListUsersOptions extends PaginationOptions {
  search?: string | undefined;
  role?: RoleName | undefined;
  accountStatus?: string | undefined;
  departmentId?: string | undefined;
  deleted?: boolean | undefined;
}

export async function listUsers(auth: AuthContext, options: ListUsersOptions) {
  const where: Prisma.UserWhereInput = {
    ...(options.role
      ? { roles: { some: { role: { name: options.role } } } }
      : {}),
    ...(options.deleted
      ? { accountStatus: "DEACTIVATED" }
      : options.accountStatus
        ? { accountStatus: options.accountStatus as never }
        : { accountStatus: { not: "DEACTIVATED" } }),
    ...(options.departmentId
      ? {
          memberships: {
            some: { departmentId: options.departmentId, isActive: true },
          },
        }
      : {}),
    ...(options.search
      ? {
          OR: [
            { fullName: { contains: options.search, mode: "insensitive" } },
            { email: { contains: options.search, mode: "insensitive" } },
            { studentId: { contains: options.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: options.page ? (options.page - 1) * (options.pageSize ?? 20) : 0,
      take: options.pageSize ?? 20,
      include: {
        roles: { include: { role: { select: { name: true } } } },
        memberships: {
          include: { department: { select: { id: true, name: true } } },
        },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return paginate(
    users.map((user) => ({
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      studentId: user.studentId,
      accountStatus: user.accountStatus,
      emailVerified: user.emailVerifiedAt !== null,
      roles: user.roles.map((role) => role.role.name),
      departments: user.memberships.map((membership) => ({
        id: membership.department.id,
        name: membership.department.name,
        departmentRole: membership.departmentRole,
        isActive: membership.isActive,
      })),
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    })),
    total,
    options,
  );
}

/**
 * Creates a staff account.
 *
 * Two ways in:
 *
 * - The administrator sets a password. The account is created active and the
 *   sign-in details are emailed to the new user, so they can sign in straight
 *   away.
 * - No password is set. The account is created pending and the user chooses
 *   their own password from the invitation link that is emailed to them.
 */
export async function inviteUser(
  auth: AuthContext,
  input: {
    email: string;
    fullName: string;
    role: RoleName;
    departmentId?: string | null | undefined;
    departmentRole?: "OFFICER" | "HEAD" | null | undefined;
    password?: string | undefined;
  },
  meta: RequestMeta = {},
) {
  assertCanGrantRole(auth, input.role);

  const config = getConfig();
  const email = normalizeEmail(input.email);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing)
    throw conflict("A user with this email address already exists.");

  if (input.departmentId) {
    const department = await prisma.department.findUnique({
      where: { id: input.departmentId },
    });
    if (!department) throw notFound("Department not found.");
  }

  const role = await prisma.role.findUnique({ where: { name: input.role } });
  if (!role) throw badRequest(`Unknown role "${input.role}".`);

  const password = input.password?.trim() ? input.password : undefined;
  const token = password ? undefined : generateToken();
  const temporaryPassword = password ?? generateToken(12);
  const now = clock.now();

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        fullName: input.fullName.trim(),
        email,
        passwordHash: await hashPassword(temporaryPassword),
        accountStatus: password ? "ACTIVE" : "PENDING_VERIFICATION",
        emailVerifiedAt: password ? now : null,
        mustChangePassword: password ? true : false,
        invitedById: auth.userId,
        roles: { create: { roleId: role.id, grantedById: auth.userId } },
        ...(input.departmentId
          ? {
              memberships: {
                create: {
                  departmentId: input.departmentId,
                  departmentRole: input.departmentRole ?? "OFFICER",
                },
              },
            }
          : {}),
      },
    });

    if (token) {
      await tx.emailVerificationToken.create({
        data: {
          userId: created.id,
          tokenHash: hashToken(token, config.SESSION_SECRET),
          expiresAt: new Date(clock.nowMs() + 24 * 3_600_000),
        },
      });
    }

    await queueNotification(
      {
        recipientId: created.id,
        type: password ? "ACCOUNT_CREDENTIALS" : "STAFF_INVITATION",
        idempotencyKey: password
          ? `account-credentials:${created.id}`
          : `staff-invitation:${created.id}`,
        payload: password
          ? {
              email,
              password: temporaryPassword,
              role: input.role,
              roleLabel: ROLE_LABELS[input.role],
            }
          : { token, detail: `You were invited as ${input.role}.` },
      },
      tx,
    );

    return created;
  });

  await writeAudit(
    auth,
    password ? "USER_CREATED" : "USER_INVITED",
    "User",
    user.id,
    { email, role: input.role, departmentId: input.departmentId ?? null },
    meta,
  );

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    roles: [input.role],
    activation: password
      ? ("PASSWORD_SET" as const)
      : ("INVITATION_SENT" as const),
  };
}

/**
 * Only a super administrator may grant the super-administrator role, and a
 * department head may only manage roles inside their own department
 * (PRD §4.5, §5.2).
 */
export function assertCanGrantRole(
  auth: AuthContext,
  targetRole: RoleName,
): void {
  if (auth.permissions.has("user:role:assign")) {
    if (targetRole === "SUPER_ADMIN" && !auth.roles.includes("SUPER_ADMIN")) {
      throw forbidden(
        "Only a super administrator can grant the super-administrator role.",
      );
    }
    return;
  }
  if (auth.permissions.has("user:manage:department")) {
    if (targetRole !== "OFFICER" && targetRole !== "DEPARTMENT_HEAD") {
      throw forbidden(
        "Department heads can only manage officer and department-head roles.",
      );
    }
    return;
  }
  throw forbidden("You are not authorised to assign roles.");
}

export async function updateUserRole(
  auth: AuthContext,
  userId: string,
  role: RoleName,
  departmentId?: string | null | undefined,
  departmentRole?: "OFFICER" | "HEAD" | null | undefined,
  meta: RequestMeta = {},
) {
  assertCanGrantRole(auth, role);

  const target = await prisma.user.findUnique({
    where: { id: userId },
    include: { roles: { include: { role: true } } },
  });
  if (!target) throw notFound("User not found.");
  assertCanManageUser(auth, target);

  if (
    auth.permissions.has("user:manage:department") &&
    !auth.permissions.has("user:role:assign")
  ) {
    const scope = auth.departments.some(
      (entry) => entry.departmentId === departmentId && entry.isActive,
    );
    if (!scope)
      throw forbidden("You can only manage staff inside your own department.");
  }

  if (
    target.id === auth.userId &&
    !target.roles.some((entry) => entry.role.name === role)
  ) {
    throw badRequest("You cannot change your own role.");
  }

  const roleRecord = await prisma.role.findUnique({ where: { name: role } });
  if (!roleRecord) throw badRequest(`Unknown role "${role}".`);

  await prisma.$transaction(async (tx) => {
    // Staff roles are scoped by department; only the STUDENT role is global.
    if (role === "STUDENT") {
      // A student must not retain department-scoped staff access.
      await tx.departmentMembership.updateMany({
        where: { userId, isActive: true },
        data: { isActive: false },
      });
      await tx.userRole.deleteMany({
        where: {
          userId,
          role: {
            name: {
              in: ["OFFICER", "DEPARTMENT_HEAD", "ADMIN", "SUPER_ADMIN"],
            },
          },
        },
      });
      await tx.userRole.create({
        data: { userId, roleId: roleRecord.id, grantedById: auth.userId },
      });
    } else {
      // Moving somebody to another department (or to a system-wide role)
      // must end their old membership, otherwise they keep stale access to
      // the previous department's queue and analytics.
      await tx.departmentMembership.updateMany({
        where: {
          userId,
          isActive: true,
          ...(departmentId ? { departmentId: { not: departmentId } } : {}),
        },
        data: { isActive: false },
      });
      // Granting a staff role replaces the student's role: a user is either a
      // student or staff, never both.
      await tx.userRole.deleteMany({
        where: {
          userId,
          role: {
            name: {
              in: [
                "STUDENT",
                "OFFICER",
                "DEPARTMENT_HEAD",
                "ADMIN",
                "SUPER_ADMIN",
              ],
            },
          },
        },
      });
      await tx.userRole.create({
        data: { userId, roleId: roleRecord.id, grantedById: auth.userId },
      });
      if (departmentId) {
        await tx.departmentMembership.upsert({
          where: { departmentId_userId: { departmentId, userId } },
          create: {
            departmentId,
            userId,
            departmentRole: departmentRole ?? "OFFICER",
          },
          update: {
            departmentRole: departmentRole ?? "OFFICER",
            isActive: true,
          },
        });
      }
    }

    await queueNotification(
      {
        recipientId: userId,
        type: "ROLE_CHANGED",
        idempotencyKey: `role-changed:${userId}:${clock.nowMs()}`,
        payload: { roleLabel: ROLE_LABELS[role] },
      },
      tx,
    );
  });

  await writeAudit(
    auth,
    "USER_ROLE_UPDATED",
    "User",
    userId,
    { role, departmentId: departmentId ?? null },
    meta,
  );

  return { userId, role };
}

export async function resetUserPassword(
  auth: AuthContext,
  userId: string,
  options: { temporaryPassword?: string | undefined } = {},
  meta: RequestMeta = {},
) {
  if (!auth.permissions.has("user:manage")) {
    throw forbidden("You are not authorised to reset passwords.");
  }
  const target = await prisma.user.findUnique({
    where: { id: userId },
    include: { roles: { include: { role: true } } },
  });
  if (!target) throw notFound("User not found.");
  assertCanManageUser(auth, target);
  if (target.id === auth.userId)
    throw badRequest("You cannot reset the password of your own account.");

  const tempPassword = options.temporaryPassword?.trim() || generateToken(12);
  const passwordHash = await hashPassword(tempPassword);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        failedLoginCount: 0,
        lockedUntil: null,
        accountStatus:
          target.accountStatus === "DEACTIVATED"
            ? target.accountStatus
            : "ACTIVE",
        emailVerifiedAt: target.emailVerifiedAt ?? clock.now(),
        mustChangePassword: true,
      },
    });
    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: clock.now() },
    });
    await queueNotification(
      {
        recipientId: userId,
        type: "ACCOUNT_CREDENTIALS",
        idempotencyKey: `account-credentials-reset:${userId}:${clock.nowMs()}`,
        payload: {
          email: target.email,
          password: tempPassword,
          role: (target.roles?.[0]?.role?.name as string) ?? "STAFF",
          roleLabel: (target.roles?.[0]?.role?.name as string) ?? "Staff",
          passwordReset: true,
        },
      },
      tx,
    );
  });

  await writeAudit(
    auth,
    "USER_PASSWORD_RESET",
    "User",
    userId,
    { forced: true },
    meta,
  );

  return { userId, email: target.email, temporaryPassword: tempPassword };
}

export async function updateUserStatus(
  auth: AuthContext,
  userId: string,
  accountStatus: "ACTIVE" | "SUSPENDED" | "DEACTIVATED",
  reason?: string,
  meta: RequestMeta = {},
) {
  if (!auth.permissions.has("user:manage")) {
    throw forbidden("You are not authorised to change account status.");
  }
  const target = await prisma.user.findUnique({
    where: { id: userId },
    include: { roles: { include: { role: true } } },
  });
  if (!target) throw notFound("User not found.");
  assertCanManageUser(auth, target);
  if (target.id === auth.userId)
    throw badRequest("You cannot change the status of your own account.");

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { accountStatus },
    });
    if (accountStatus !== "ACTIVE") {
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: clock.now() },
      });
    }
    if (accountStatus === "SUSPENDED") {
      await queueNotification(
        {
          recipientId: userId,
          type: "ACCOUNT_SUSPENDED",
          idempotencyKey: `account-suspended:${userId}:${clock.nowMs()}`,
          payload: { note: reason ?? undefined },
        },
        tx,
      );
    }
    if (accountStatus === "DEACTIVATED") {
      await queueNotification(
        {
          recipientId: userId,
          type: "ACCOUNT_DEACTIVATED",
          idempotencyKey: `account-deactivated:${userId}:${clock.nowMs()}`,
          payload: { note: reason ?? undefined },
        },
        tx,
      );
    }
    if (accountStatus === "ACTIVE" && target.accountStatus !== "ACTIVE") {
      await queueNotification(
        {
          recipientId: userId,
          type: "ACCOUNT_REACTIVATED",
          idempotencyKey: `account-reactivated:${userId}:${clock.nowMs()}`,
          payload: { note: reason ?? undefined },
        },
        tx,
      );
    }
  });

  await writeAudit(
    auth,
    "USER_STATUS_UPDATED",
    "User",
    userId,
    { accountStatus, reason: reason ?? null },
    meta,
  );

  return { userId, accountStatus };
}

export async function createDepartment(
  auth: AuthContext,
  input: {
    name: string;
    description?: string | undefined;
    contactEmail?: string | undefined;
    isActive?: boolean | undefined;
    isFallbackQueue?: boolean | undefined;
    sortOrder?: number | undefined;
  },
  meta: RequestMeta = {},
) {
  const department = await prisma.department.create({
    data: {
      name: input.name.trim(),
      description: input.description ?? null,
      contactEmail: input.contactEmail ?? null,
      isActive: input.isActive ?? true,
      isFallbackQueue: input.isFallbackQueue ?? false,
      sortOrder: input.sortOrder ?? 0,
    },
  });
  await writeAudit(
    auth,
    "DEPARTMENT_CREATED",
    "Department",
    department.id,
    { name: department.name },
    meta,
  );
  return department;
}

export async function updateDepartment(
  auth: AuthContext,
  departmentId: string,
  input: {
    name?: string | undefined;
    description?: string | undefined;
    contactEmail?: string | undefined;
    isActive?: boolean | undefined;
    isFallbackQueue?: boolean | undefined;
    sortOrder?: number | undefined;
  },
  meta: RequestMeta = {},
) {
  const existing = await prisma.department.findUnique({
    where: { id: departmentId },
  });
  if (!existing) throw notFound("Department not found.");

  const department = await prisma.department.update({
    where: { id: departmentId },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.contactEmail !== undefined
        ? { contactEmail: input.contactEmail }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.isFallbackQueue !== undefined
        ? { isFallbackQueue: input.isFallbackQueue }
        : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    },
  });
  await writeAudit(
    auth,
    "DEPARTMENT_UPDATED",
    "Department",
    departmentId,
    input as Prisma.InputJsonValue,
    meta,
  );
  return department;
}

export async function createCategory(
  auth: AuthContext,
  input: {
    name: string;
    description?: string | undefined;
    departmentId?: string | null | undefined;
    defaultPriority?: "LOW" | "NORMAL" | "HIGH" | "URGENT" | undefined;
    isActive?: boolean | undefined;
    isSensitive?: boolean | undefined;
    sortOrder?: number | undefined;
  },
  meta: RequestMeta = {},
) {
  if (input.departmentId) {
    const department = await prisma.department.findUnique({
      where: { id: input.departmentId },
    });
    if (!department) throw notFound("Department not found.");
  }
  const category = await prisma.category.create({
    data: {
      name: input.name.trim(),
      description: input.description ?? null,
      departmentId: input.departmentId ?? null,
      defaultPriority: input.defaultPriority ?? "NORMAL",
      isActive: input.isActive ?? true,
      isSensitive: input.isSensitive ?? false,
      sortOrder: input.sortOrder ?? 0,
    },
  });
  await writeAudit(
    auth,
    "CATEGORY_CREATED",
    "Category",
    category.id,
    { name: category.name },
    meta,
  );
  return category;
}

export async function updateCategory(
  auth: AuthContext,
  categoryId: string,
  input: {
    name?: string | undefined;
    description?: string | undefined;
    departmentId?: string | null | undefined;
    defaultPriority?: "LOW" | "NORMAL" | "HIGH" | "URGENT" | undefined;
    isActive?: boolean | undefined;
    isSensitive?: boolean | undefined;
    sortOrder?: number | undefined;
  },
  meta: RequestMeta = {},
) {
  const existing = await prisma.category.findUnique({
    where: { id: categoryId },
  });
  if (!existing) throw notFound("Category not found.");

  const category = await prisma.category.update({
    where: { id: categoryId },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.departmentId !== undefined
        ? { departmentId: input.departmentId }
        : {}),
      ...(input.defaultPriority !== undefined
        ? { defaultPriority: input.defaultPriority }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.isSensitive !== undefined
        ? { isSensitive: input.isSensitive }
        : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    },
  });
  await writeAudit(
    auth,
    "CATEGORY_UPDATED",
    "Category",
    categoryId,
    input as Prisma.InputJsonValue,
    meta,
  );
  return category;
}

/** Turns a JSON metadata value into one readable sentence for the audit table. */
function describeAuditValue(
  value: Prisma.JsonValue | null | undefined,
): string {
  if (value === null || value === undefined) return "None";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  if (Array.isArray(value)) {
    return value.map((entry) => describeAuditValue(entry)).join(", ");
  }
  return Object.entries(value)
    .map(
      ([key, entry]) =>
        `${humanizeAuditKey(key)}: ${describeAuditValue(entry)}`,
    )
    .join(" · ");
}

function humanizeAuditKey(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\bId\b/g, "ID")
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export async function listAuditLogs(
  auth: AuthContext,
  options: PaginationOptions & {
    action?: string;
    entityType?: string;
    actorId?: string;
  },
) {
  const where: Prisma.AuditLogWhereInput = {
    ...(options.action ? { action: options.action } : {}),
    ...(options.entityType ? { entityType: options.entityType } : {}),
    ...(options.actorId ? { actorId: options.actorId } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: options.page ? (options.page - 1) * (options.pageSize ?? 20) : 0,
      take: options.pageSize ?? 20,
      include: { actor: { select: { id: true, fullName: true, email: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);
  const entries = items.map(({ metadata, ...entry }) => ({
    ...entry,
    details: describeAuditValue(metadata),
  }));
  return paginate(entries, total, options);
}

const SETTING_DEFAULTS = {
  institutionName: "Campus Resolve",
  institutionEmailDomains: getConfig().INSTITUTION_EMAIL_DOMAINS,
  reminderIntervalMinutes: 120,
  escalationAfterReminders: 3,
  maxReminders: 8,
  autoCloseDays: 14,
  ticketRetentionMonths: 24,
  attachmentRetentionMonths: 12,
  allowStudentOfficerSelection: true,
  remindersPaused: false,
  supportEmail: getConfig().SUPPORT_EMAIL,
} as const;

export async function getSettings() {
  const rows = await prisma.systemSetting.findMany();
  const stored = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return { ...SETTING_DEFAULTS, ...stored };
}

export async function updateSettings(
  auth: AuthContext,
  input: Record<string, unknown>,
  meta: RequestMeta = {},
) {
  const entries = Object.entries(input).filter(
    ([, value]) => value !== undefined,
  );
  await prisma.$transaction(
    entries.map(([key, value]) =>
      prisma.systemSetting.upsert({
        where: { key },
        create: {
          key,
          value: value as Prisma.InputJsonValue,
          updatedById: auth.userId,
        },
        update: {
          value: value as Prisma.InputJsonValue,
          updatedById: auth.userId,
        },
      }),
    ),
  );
  await writeAudit(
    auth,
    "SETTINGS_UPDATED",
    "SystemSetting",
    null,
    input as Prisma.InputJsonValue,
    meta,
  );
  return getSettings();
}

/** Operational export of authorised reports (PRD §14.3). */
export async function exportReport(
  auth: AuthContext,
  type: "tickets" | "analytics" | "notifications" | "audit",
  format: "csv" | "json",
  options: {
    from?: Date | undefined;
    to?: Date | undefined;
    departmentId?: string | undefined;
    academicPeriodId?: string | undefined;
  } = {},
) {
  if (!auth.permissions.has("export:create")) {
    throw forbidden("You are not authorised to export reports.");
  }

  const period = options.academicPeriodId
    ? await prisma.academicPeriod.findUnique({
        where: { id: options.academicPeriodId },
      })
    : null;
  if (options.academicPeriodId && !period)
    throw notFound("Academic period not found.");

  const from =
    options.from ??
    period?.startsAt ??
    new Date(clock.nowMs() - 30 * 86_400_000);
  const to = options.to ?? period?.endsAt ?? clock.now();
  const periodLabel = period
    ? academicPeriodLabel({
        academicYear: period.academicYear,
        semester: period.semester as SemesterTerm,
      })
    : "";

  if (type === "tickets") {
    const tickets = await prisma.ticket.findMany({
      where: {
        createdAt: { gte: from, lte: to },
        ...(options.departmentId ? { departmentId: options.departmentId } : {}),
        ...(options.academicPeriodId
          ? { academicPeriodId: options.academicPeriodId }
          : {}),
      },
      select: {
        referenceNumber: true,
        subject: true,
        status: true,
        priority: true,
        createdAt: true,
        resolvedAt: true,
        reopenedCount: true,
        remindersSentInCycle: true,
        department: { select: { name: true } },
        category: { select: { name: true } },
        student: { select: { studentId: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const rows = tickets.map((ticket) => ({
      reference: ticket.referenceNumber,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
      period: periodLabel,
      category: ticket.category.name,
      department: ticket.department.name,
      studentId: ticket.student.studentId ?? "",
      createdAt: ticket.createdAt.toISOString(),
      resolvedAt: ticket.resolvedAt?.toISOString() ?? "",
      reopened: ticket.reopenedCount,
      reminders: ticket.remindersSentInCycle,
    }));
    return format === "json" ? { rows } : { csv: toCsv(rows) };
  }

  if (type === "notifications") {
    const notifications = await prisma.notification.findMany({
      where: { createdAt: { gte: from, lte: to } },
      select: {
        id: true,
        type: true,
        status: true,
        attemptCount: true,
        sentAt: true,
        createdAt: true,
        recipient: { select: { email: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    const rows = notifications.map((notification) => ({
      id: notification.id,
      type: notification.type,
      status: notification.status,
      attempts: notification.attemptCount,
      recipient: notification.recipient.email,
      createdAt: notification.createdAt.toISOString(),
      sentAt: notification.sentAt?.toISOString() ?? "",
    }));
    return format === "json" ? { rows } : { csv: toCsv(rows) };
  }

  if (type === "audit") {
    const logs = await prisma.auditLog.findMany({
      where: { createdAt: { gte: from, lte: to } },
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        createdAt: true,
        actor: { select: { email: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    const rows = logs.map((log) => ({
      id: log.id,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId ?? "",
      actor: log.actor?.email ?? "",
      createdAt: log.createdAt.toISOString(),
    }));
    return format === "json" ? { rows } : { csv: toCsv(rows) };
  }

  const analytics = await prisma.ticket.groupBy({
    by: ["departmentId", "status"],
    where: {
      createdAt: { gte: from, lte: to },
      ...(options.academicPeriodId
        ? { academicPeriodId: options.academicPeriodId }
        : {}),
    },
    _count: { _all: true },
  });
  const departments = await prisma.department.findMany({
    select: { id: true, name: true },
  });
  const nameById = new Map(
    departments.map((department) => [department.id, department.name]),
  );
  const rows = analytics.map((entry) => ({
    period: periodLabel,
    department: nameById.get(entry.departmentId) ?? entry.departmentId,
    status: entry.status,
    count: entry._count._all,
  }));
  return format === "json" ? { rows } : { csv: toCsv(rows) };
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0] as Record<string, unknown>);
  const escape = (value: unknown): string => {
    const text = value === null || value === undefined ? "" : String(value);
    if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  };
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((header) => escape(row[header])).join(","));
  }
  return lines.join("\n");
}

export const ASSIGNABLE_ROLE_NAMES = Object.keys(
  ASSIGNABLE_ROLES,
) as RoleName[];
