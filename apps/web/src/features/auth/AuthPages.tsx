import { useCallback, useEffect, useRef, useState } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  GraduationCap,
  ShieldCheck,
} from "lucide-react";
import {
  acceptInvitationSchema,
  loginSchema,
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  normalizeEmail,
  verifyOtpSchema,
} from "@campus-resolve/shared";
import { api, ApiError } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { ThemeToggle, useTheme } from "../../lib/theme";
import {
  Button,
  Card,
  CardBody,
  FormField,
  Input,
  PasswordField,
  cn,
  useToast,
} from "../../components/ui";

interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleIdentityApi {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
  }) => void;
  renderButton: (
    element: HTMLElement,
    options: {
      theme: "outline" | "filled_black";
      size: "large";
      text: "continue_with";
      shape: "rectangular";
      width: number;
    },
  ) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentityApi } };
  }
}

let googleIdentityScript: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (window.google?.accounts.id) return Promise.resolve();
  if (!googleIdentityScript) {
    const scriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://accounts.google.com/gsi/client"]',
      );
      const script = existing ?? document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.addEventListener("load", () => resolve(), { once: true });
      script.addEventListener(
        "error",
        () => reject(new Error("Google sign-in could not be loaded.")),
        { once: true },
      );
      if (!existing) document.head.appendChild(script);
    });
    googleIdentityScript = scriptPromise.catch((error: unknown) => {
      googleIdentityScript = null;
      throw error;
    });
  }
  return googleIdentityScript ?? Promise.resolve();
}

function GoogleSignInButton({
  onCredential,
  onSetupMissing,
}: {
  onCredential: (credential: string) => void;
  onSetupMissing: () => void;
}) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const { theme } = useTheme();
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (!clientId || !buttonRef.current) return;
    let active = true;
    loadGoogleIdentityScript()
      .then(() => {
        if (!active || !buttonRef.current || !window.google) return;
        const width = Math.max(
          200,
          Math.min(buttonRef.current.clientWidth, 400),
        );
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: ({ credential }) => onCredential(credential),
        });
        buttonRef.current.replaceChildren();
        window.google.accounts.id.renderButton(buttonRef.current, {
          theme: theme === "dark" ? "filled_black" : "outline",
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          width,
        });
      })
      .catch(() => {
        if (active) onSetupMissing();
      });
    return () => {
      active = false;
    };
  }, [clientId, onCredential, onSetupMissing, theme]);

  if (!clientId) {
    return (
      <button
        type="button"
        onClick={onSetupMissing}
        className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
      >
        <GoogleMark /> Continue with Google
      </button>
    );
  }
  return (
    <div
      ref={buttonRef}
      className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
    />
  );
}
function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 38.02 46.98 31.88 46.98 24.55Z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.94 23.94 0 0 0 0 24c0 3.88.93 7.55 2.56 10.78l7.97-6.19Z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.14 1.44-4.88 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"
      />
    </svg>
  );
}

function AuthShell({
  children,
  immersive = false,
}: {
  children: React.ReactNode;
  immersive?: boolean;
}) {
  if (immersive) {
    return (
      <div className="auth-immersive min-h-screen w-full bg-white text-slate-900 dark:bg-slate-950 dark:text-white lg:grid lg:grid-cols-[53%_47%]">
        <aside className="relative hidden min-h-screen overflow-hidden bg-[#080d16] px-10 py-9 text-white lg:flex lg:flex-col lg:justify-between xl:px-16 xl:py-12">
          <div
            className="auth-art pointer-events-none absolute inset-0 opacity-70"
            aria-hidden="true"
          />
          <Link
            to="/"
            className="relative z-10 inline-flex w-fit items-center gap-3"
            aria-label="Campus Resolve home"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-slate-950 dark:!bg-white dark:!text-slate-950">
              <GraduationCap className="h-6 w-6" />
            </span>
            <span className="text-xl font-semibold tracking-tight">
              Campus Resolve
            </span>
          </Link>
          <div className="relative z-10 max-w-2xl py-12">
            <p className="mb-5 text-sm font-medium text-slate-400">
              Ghana Communication Technology University
            </p>
            <h2 className="max-w-2xl text-5xl font-semibold leading-[1.08] tracking-[-0.045em] xl:text-6xl">
              A clearer way to get support.
            </h2>
            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-400">
              Every concern deserves a clear path forward. Report an issue,
              follow its progress, and know who is taking care of it.
            </p>
            <ul className="mt-10 space-y-4 text-base text-slate-300">
              {[
                "One place for academic and administrative reports",
                "Updates and status you can follow",
                "A clear record from submission to resolution",
              ].map((item) => (
                <li key={item} className="flex items-center gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-400/10 text-emerald-400">
                    <Check className="h-4 w-4" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <p className="relative z-10 text-sm text-slate-500">
            © {new Date().getFullYear()} Campus Resolve{" "}
            <span className="mx-2">·</span> Built for campus communities
          </p>
        </aside>
        <section className="flex min-h-screen w-full flex-col bg-white transition-colors dark:bg-slate-950">
          <header className="flex items-center justify-end px-5 py-5 sm:px-8 lg:px-10">
            <ThemeToggle className="text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" />
          </header>
          <main className="flex w-full flex-1 items-center px-5 py-8 sm:px-10 lg:px-12 xl:px-16">
            <div className="w-full">{children}</div>
          </main>
        </section>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-white text-slate-900 lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(440px,0.95fr)]">
      <aside className="relative hidden min-h-screen overflow-hidden bg-[#102b3f] px-12 py-10 text-white lg:flex lg:flex-col lg:justify-between xl:px-16">
        <div className="absolute inset-0 auth-art" aria-hidden="true" />
        <Link
          to="/"
          className="relative z-10 inline-flex w-fit items-center gap-3"
          aria-label="Campus Resolve home"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20">
            <GraduationCap className="h-6 w-6" />
          </span>
          <span>
            <span className="block text-base font-semibold tracking-tight">
              Campus Resolve
            </span>
            <span className="mt-0.5 block text-xs text-white/60">
              Ghana Communication Technology University
            </span>
          </span>
        </Link>
        <div className="relative z-10 max-w-xl pb-8">
          <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80">
            <ShieldCheck className="h-3.5 w-3.5" /> A clearer way to get support
          </span>
          <h2 className="max-w-lg text-4xl font-semibold leading-[1.12] tracking-[-0.035em] xl:text-5xl">
            Every concern deserves a clear path forward.
          </h2>
          <p className="mt-5 max-w-md text-base leading-7 text-white/65">
            Report an academic or administrative issue, follow its progress, and
            know who is taking care of it.
          </p>
          <div className="mt-10 grid max-w-md grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <span className="text-sm font-semibold">One place to report</span>
              <p className="mt-1 text-xs leading-5 text-white/55">
                Keep your request and updates together.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <span className="text-sm font-semibold">
                Progress you can follow
              </span>
              <p className="mt-1 text-xs leading-5 text-white/55">
                See status, history, and next steps.
              </p>
            </div>
          </div>
        </div>
        <p className="relative z-10 text-xs text-white/40">
          A campus service for students and staff
        </p>
      </aside>
      <div className="flex min-h-screen flex-col px-5 py-6 sm:px-8 lg:px-10 xl:px-16">
        <div className="mb-10 flex items-center justify-between lg:hidden">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 font-semibold tracking-tight"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </span>
            Campus Resolve
          </Link>
          <span className="text-xs text-slate-500">GCTU</span>
        </div>
        <div className="flex flex-1 items-center justify-center py-4">
          <div className="w-full">{children}</div>
        </div>
        <p className="pt-6 text-center text-xs text-slate-400">Secure access</p>
      </div>
    </div>
  );
}

function AuthCard({
  title,
  description,
  children,
  footer,
  immersive = false,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  immersive?: boolean;
}) {
  return (
    <Card
      className={cn(
        "w-full",
        immersive && "mx-auto max-w-xl border-0 bg-transparent shadow-none",
      )}
    >
      <CardBody
        className={cn(
          "space-y-7 p-6 sm:p-8 lg:p-10",
          immersive && "space-y-8 p-0",
        )}
      >
        <div className={immersive ? "text-center" : undefined}>
          {!immersive ? (
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-brand-700 dark:text-brand-300">
              Campus Resolve
            </p>
          ) : null}
          <h1 className="text-3xl font-semibold leading-tight tracking-[-0.035em] text-slate-950 dark:text-white sm:text-4xl">
            {title}
          </h1>
          {description ? (
            <p
              className={cn(
                "mt-3 max-w-xl text-sm leading-6 text-slate-600 dark:text-slate-400 sm:text-base",
                immersive && "mx-auto",
              )}
            >
              {description}
            </p>
          ) : null}
        </div>
        {children}
      </CardBody>
      {footer ? (
        <div className="border-t border-slate-200 px-0 pt-6 text-center text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
          {footer}
        </div>
      ) : null}
    </Card>
  );
}

function OtpDigit({
  value,
  index,
  onChange,
  disabled,
  delay,
}: {
  value: string;
  index: number;
  onChange: (index: number, value: string) => void;
  disabled?: boolean;
  delay: number;
}) {
  return (
    <div className="flex items-center justify-center">
      <Input
        className={`otp-digit h-14 w-14 text-center text-2xl font-semibold tabular-nums${value ? " is-filled" : ""}`}
        id={`otp-${index}`}
        maxLength={index === 0 ? 6 : 1}
        value={value}
        disabled={disabled}
        aria-label={`Verification code digit ${index + 1}`}
        style={{ animationDelay: `${delay}ms` }}
        onChange={(event) => {
          onChange(index, event.target.value);
        }}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData("text").replace(/\D/g, "");
          if (pasted) {
            event.preventDefault();
            onChange(index, pasted);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Backspace" && !value && index > 0) {
            document.getElementById(`otp-${index - 1}`)?.focus();
          }
          if (event.key === "ArrowLeft" && index > 0)
            document.getElementById(`otp-${index - 1}`)?.focus();
          if (event.key === "ArrowRight" && index < 5)
            document.getElementById(`otp-${index + 1}`)?.focus();
        }}
        autoComplete={index === 0 ? "one-time-code" : "off"}
        inputMode="numeric"
        pattern="[0-9]*"
        spellCheck={false}
      />
    </div>
  );
}

// Professional divider with "or continue with" text
export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const signInRequestInFlight = useRef(false);
  const onGoogleCredential = useCallback(
    async (credential: string) => {
      setError(null);
      try {
        await api.post("/api/v1/auth/google", { credential });
        await auth.refresh();
        navigate("/home", { replace: true });
      } catch (caught) {
        setError((caught as ApiError).message);
      }
    },
    [auth.refresh, navigate],
  );
  const onGoogleSetupMissing = useCallback(() => {
    setError(
      "Google sign-in needs VITE_GOOGLE_CLIENT_ID and GOOGLE_CLIENT_ID to be configured.",
    );
  }, []);
  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  if (auth.isAuthenticated) {
    if (auth.hasRole("SUPER_ADMIN") || auth.hasRole("ADMIN"))
      return <Navigate to="/admin/dashboard" replace />;
    if (auth.isStaff) return <Navigate to="/staff" replace />;
    return <Navigate to="/dashboard" replace />;
  }

  const onSubmit = form.handleSubmit(async (values) => {
    if (signInRequestInFlight.current) return;
    signInRequestInFlight.current = true;
    setError(null);
    try {
      await api.post("/api/v1/auth/login", values);
      await auth.refresh();
      // Role-aware landing: HomeRedirect sends students, staff, and admins to
      // the dashboard that matches their permissions.
      navigate("/home", { replace: true });
    } catch (caught) {
      const apiError = caught as ApiError;
      if (apiError.code === "EMAIL_NOT_VERIFIED") {
        toast.push({
          tone: "info",
          title: "Verify your email",
          description: "We sent a new 6-digit code to your email address.",
        });
        navigate(`/verify-otp?email=${encodeURIComponent(values.email)}`, {
          replace: true,
          state: { password: values.password },
        });
        return;
      }
      setError(apiError.message);
    } finally {
      signInRequestInFlight.current = false;
    }
  });

  return (
    <AuthShell immersive>
      <AuthCard
        immersive
        title="Welcome back"
        description="Sign in to follow your reports, updates, and next steps."
        footer={
          <>
            New to Campus Resolve?{" "}
            <Link
              to="/register"
              className="font-semibold text-brand-700 underline hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
            >
              Create an account
            </Link>
          </>
        }
      >
        <form className="w-full space-y-5" onSubmit={onSubmit} noValidate>
          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
            >
              {error}
            </div>
          ) : null}
          <FormField
            label="Email"
            htmlFor="email"
            required
            error={form.formState.errors.email?.message}
          >
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              {...form.register("email")}
            />
          </FormField>
          <FormField
            label="Password"
            htmlFor="password"
            required
            error={form.formState.errors.password?.message}
          >
            <PasswordField
              id="password"
              autoComplete="current-password"
              {...form.register("password")}
            />
          </FormField>

          <div className="-mt-2 flex justify-end">
            <Link
              to="/forgot-password"
              className="group inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 hover:text-brand-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:text-brand-300 dark:hover:bg-white/5 dark:hover:text-white"
            >
              Forgot your password?
              <ArrowUpRight
                className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                aria-hidden
              />
            </Link>
          </div>
          <Button
            type="submit"
            className="auth-submit group"
            loading={form.formState.isSubmitting}
            disabled={form.formState.isSubmitting}
          >
            Sign in
            <ArrowRight className="ml-2 h-5 w-5" aria-hidden />
          </Button>
        </form>
        <div className="my-6 flex items-center gap-4 text-xs font-medium uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
          <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          or continue with
          <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        </div>
        <GoogleSignInButton
          onCredential={onGoogleCredential}
          onSetupMissing={onGoogleSetupMissing}
        />
        <p className="mt-3 text-center text-xs text-slate-500 dark:text-slate-400">
          Continue with Google signs you in, or creates a student account the
          first time you use it with your verified Google email. By continuing
          you agree to the{" "}
          <Link
            to="/terms"
            className="font-semibold text-brand-700 underline hover:text-brand-800 dark:text-brand-300"
          >
            usage terms
          </Link>{" "}
          and{" "}
          <Link
            to="/privacy"
            className="font-semibold text-brand-700 underline hover:text-brand-800 dark:text-brand-300"
          >
            privacy notice
          </Link>
          .
        </p>
      </AuthCard>
    </AuthShell>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const registrationRequestInFlight = useRef(false);
  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: "",
      email: "",
      studentId: "",
      password: "",
      acceptTerms: false as never,
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (registrationRequestInFlight.current) return;
    registrationRequestInFlight.current = true;
    setError(null);
    try {
      await api.post("/api/v1/auth/register", {
        ...values,
        email: normalizeEmail(values.email),
        studentId: values.studentId?.trim() || undefined,
      });
      setDone(true);
    } catch (caught) {
      const apiError = caught as ApiError;
      setError(apiError.message);
      const fields = apiError.fieldErrors();
      for (const [field, message] of Object.entries(fields)) {
        form.setError(field as never, { message });
      }
    } finally {
      registrationRequestInFlight.current = false;
    }
  });

  useEffect(() => {
    if (done) {
      navigate(
        `/verify-otp?email=${encodeURIComponent(form.getValues("email"))}`,
        {
          replace: true,
        },
      );
    }
  }, [done, form.getValues, navigate]);

  if (done) return null;

  return (
    <AuthShell immersive>
      <AuthCard
        immersive
        title="Create your account"
        description="Set up your student account to report an issue and follow its progress from one place."
        footer={
          <>
            Already registered?{" "}
            <Link
              to="/login"
              className="font-semibold text-brand-700 underline hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
            >
              Sign in
            </Link>
          </>
        }
      >
        <form className="w-full space-y-5" onSubmit={onSubmit} noValidate>
          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
            >
              {error}
            </div>
          ) : null}
          <FormField
            label="Full name"
            htmlFor="fullName"
            required
            error={form.formState.errors.fullName?.message}
          >
            <Input
              id="fullName"
              autoComplete="name"
              {...form.register("fullName")}
            />
          </FormField>
          <FormField
            label="Email"
            htmlFor="email"
            required
            error={form.formState.errors.email?.message}
            hint="Enter the email address you will use to sign in."
          >
            <Input
              id="email"
              type="email"
              autoComplete="email"
              {...form.register("email")}
            />
          </FormField>
          <FormField
            label="Student ID"
            htmlFor="studentId"
            error={form.formState.errors.studentId?.message}
            hint="Optional. Your student ID, if you have one."
          >
            <Input id="studentId" {...form.register("studentId")} />
          </FormField>
          <FormField
            label="Password"
            htmlFor="password"
            required
            error={form.formState.errors.password?.message}
            hint="At least 10 characters with upper case, lower case, and a number."
          >
            <PasswordField
              id="password"
              autoComplete="new-password"
              {...form.register("password")}
            />
          </FormField>

          <div className="text-sm text-slate-600 dark:text-slate-300">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                {...form.register("acceptTerms")}
              />
              <span>
                I accept the{" "}
                <Link
                  to="/privacy"
                  className="font-semibold text-brand-700 underline underline-offset-2 hover:text-brand-900 dark:text-brand-300 dark:hover:text-white"
                >
                  privacy notice
                </Link>{" "}
                and the{" "}
                <Link
                  to="/terms"
                  className="font-semibold text-brand-700 underline underline-offset-2 hover:text-brand-900 dark:text-brand-300 dark:hover:text-white"
                >
                  usage terms
                </Link>{" "}
                for academic issue reporting.
              </span>
            </label>
          </div>
          {form.formState.errors.acceptTerms?.message ? (
            <p className="mt-1 text-xs font-medium text-rose-600" role="alert">
              {form.formState.errors.acceptTerms.message}
            </p>
          ) : null}

          <Button
            type="submit"
            className="auth-submit group"
            loading={form.formState.isSubmitting}
            disabled={form.formState.isSubmitting}
          >
            Create account
            <ArrowRight className="ml-2 h-5 w-5" aria-hidden />
          </Button>
        </form>
      </AuthCard>
    </AuthShell>
  );
}

// Export the remaining pages that depend on AuthPages exports
export function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const form = useForm<z.infer<typeof acceptInvitationSchema>>({
    resolver: zodResolver(acceptInvitationSchema),
    defaultValues: { token, password: "" },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await api.post("/api/v1/auth/accept-invitation", values);
      setDone(true);
    } catch (caught) {
      setError((caught as ApiError).message);
    }
  });

  if (done) {
    return (
      <AuthShell>
        <AuthCard
          title="Your staff account is active"
          description="Choose a password and you can start working on reports."
        >
          <div className="space-y-4 text-center">
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              The invitation has been accepted.
            </p>
            <Link to="/login">
              <Button className="w-full sm:w-auto">Go to sign in</Button>
            </Link>
          </div>
        </AuthCard>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthCard
        title="Accept your staff invitation"
        description="Choose the password you will use to sign in."
      >
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
            >
              {error}
            </div>
          ) : null}
          <FormField
            label="New password"
            htmlFor="password"
            required
            error={form.formState.errors.password?.message}
          >
            <PasswordField
              id="password"
              autoComplete="new-password"
              {...form.register("password")}
            />
          </FormField>
          <Button
            type="submit"
            className="w-full"
            loading={form.formState.isSubmitting}
          >
            Activate my account
          </Button>
        </form>
      </AuthCard>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resetLinkRequestInFlight = useRef(false);
  const form = useForm<z.infer<typeof forgotPasswordSchema>>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (resetLinkRequestInFlight.current) return;
    resetLinkRequestInFlight.current = true;
    setError(null);
    try {
      await api.post("/api/v1/auth/forgot-password", values);
      setSent(true);
    } catch (caught) {
      setError((caught as ApiError).message);
    } finally {
      resetLinkRequestInFlight.current = false;
    }
  });

  return (
    <AuthShell immersive>
      <AuthCard
        title="Reset your password"
        description="We will email you a single-use link that expires in 60 minutes."
        immersive
      >
        {sent ? (
          <div className="space-y-4 text-center">
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              If the account exists, a password reset link has been sent.
            </p>
            <Link
              to="/login"
              className="font-semibold text-indigo-600 hover:text-indigo-700 underline"
            >
              Back to sign in
            </Link>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={onSubmit} noValidate>
            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
              >
                {error}
              </div>
            ) : null}
            <FormField
              label="Email"
              htmlFor="email"
              required
              error={form.formState.errors.email?.message}
            >
              <Input
                id="email"
                type="email"
                autoComplete="email"
                {...form.register("email")}
              />
            </FormField>
            <Button
              type="submit"
              className="auth-submit group"
              loading={form.formState.isSubmitting}
              disabled={form.formState.isSubmitting}
            >
              Send reset link
              <ArrowRight className="ml-2 h-5 w-5" aria-hidden />
            </Button>
          </form>
        )}
      </AuthCard>
    </AuthShell>
  );
}

export function VerifyOtpPage() {
  const [params] = useSearchParams();
  const location = useLocation();
  const email = params.get("email") ?? "";
  const loginPassword = (location.state as { password?: string } | null)
    ?.password;
  const navigate = useNavigate();
  const toast = useToast();
  const auth = useAuth();
  const [verifying, setVerifying] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [otpValues, setOtpValues] = useState<string[]>([
    "",
    "",
    "",
    "",
    "",
    "",
  ]);
  const otpValuesRef = useRef(otpValues);
  const verificationInFlight = useRef(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const form = useForm<z.infer<typeof verifyOtpSchema>>({
    resolver: zodResolver(verifyOtpSchema),
    defaultValues: { email, otp: "" },
  });

  const onDigitChange = (index: number, value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    const next = [...otpValuesRef.current];
    if (digits.length > 1) {
      const start = digits.length === 6 ? 0 : index;
      if (digits.length === 6) next.fill("");
      digits.split("").forEach((digit, offset) => {
        if (start + offset < 6) next[start + offset] = digit;
      });
    } else {
      next[index] = digits.slice(-1);
    }
    otpValuesRef.current = next;
    setOtpValues(next);
    setOtpError(null);

    const nextEmptyIndex = next.findIndex((digit) => !digit);
    if (digits && nextEmptyIndex >= 0) {
      document.getElementById(`otp-${nextEmptyIndex}`)?.focus();
    }

    const code = next.join("");
    form.setValue("otp", code, { shouldValidate: code.length === 6 });
    if (code.length === 6 && !verificationInFlight.current) {
      window.setTimeout(() => void onSubmit(), 0);
    }
  };

  const onSubmit = form.handleSubmit(async (values) => {
    if (verificationInFlight.current) return;
    verificationInFlight.current = true;
    setVerifying(true);
    setOtpError(null);
    setMessage(null);
    try {
      await api.post("/api/v1/auth/verify-otp", {
        email: values.email,
        otp: values.otp,
      });

      if (loginPassword) {
        try {
          await api.post("/api/v1/auth/login", {
            email: values.email,
            password: loginPassword,
          });
          await auth.refresh();
          toast.push({
            tone: "success",
            title: "Email verified",
            description: "Your account is active and you are now signed in.",
          });
          navigate("/home", { replace: true });
          return;
        } catch {
          // The account is verified even if the automatic sign-in fails.
        }
      }

      toast.push({
        tone: "success",
        title: "Email verified",
        description: "You can now sign in with your password.",
      });
      navigate("/login", { replace: true });
    } catch (caught) {
      setOtpError((caught as ApiError).message);

      if (caught instanceof ApiError && caught.status === 400) {
        const cleared = ["", "", "", "", "", ""];
        otpValuesRef.current = cleared;
        setOtpValues(cleared);
        form.setValue("otp", "", { shouldValidate: false });
        form.clearErrors("otp");
        setShakeKey((current) => current + 1);
      }
    } finally {
      verificationInFlight.current = false;
      setVerifying(false);
    }
  });

  const resendOtp = async () => {
    setOtpError(null);
    setMessage(null);
    try {
      await api.post("/api/v1/auth/resend-verification", { email });
      setResendSeconds(30);
      setMessage(
        "A new verification code has been sent to your email address.",
      );
    } catch (caught) {
      setOtpError((caught as ApiError).message);
    }
  };

  useEffect(() => {
    if (resendSeconds <= 0) return undefined;
    const timer = setTimeout(() => {
      setResendSeconds((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  useEffect(() => {
    if (shakeKey > 0) document.getElementById("otp-0")?.focus();
  }, [shakeKey]);

  const resendable = resendSeconds === 0;

  return (
    <AuthShell immersive>
      <AuthCard
        immersive
        title="Verify your email"
        description={
          email
            ? `Enter the 6-digit code sent to ${email}.`
            : "Enter the 6-digit code sent to your email address."
        }
        footer={
          <>
            Already verified?{" "}
            <Link
              to="/login"
              className="font-semibold text-brand-700 underline hover:text-brand-900 dark:text-brand-300 dark:hover:text-white"
            >
              Sign in
            </Link>
          </>
        }
      >
        {otpError ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {otpError}
          </div>
        ) : null}

        {message ? (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
          >
            {message}
          </div>
        ) : null}

        <form className="space-y-5" onSubmit={onSubmit} noValidate>
          <FormField
            label="Verification code"
            htmlFor="otp-0"
            required
            error={form.formState.errors.otp?.message}
          >
            <div
              key={shakeKey}
              data-testid="otp-group"
              className={`auth-otp-group flex flex-wrap justify-center gap-3 sm:justify-start${shakeKey > 0 ? " animate-otp-shake" : ""}`}
            >
              {otpValues.map((value, index) => (
                <OtpDigit
                  key={index}
                  index={index}
                  value={value}
                  onChange={onDigitChange}
                  disabled={verifying}
                  delay={index * 70}
                />
              ))}
            </div>
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              Didn&apos;t receive the code?{" "}
              {resendable ? (
                <button
                  type="button"
                  onClick={resendOtp}
                  disabled={verifying}
                  className="font-semibold text-brand-700 underline decoration-brand-300 underline-offset-4 hover:text-brand-900 disabled:opacity-50 dark:text-brand-300 dark:hover:text-brand-200"
                >
                  Resend code
                </button>
              ) : (
                <>Resend in {resendSeconds}s</>
              )}
            </p>
          </FormField>
          <div className="min-h-6" aria-live="polite">
            {verifying ? (
              <p
                role="status"
                className="flex items-center gap-2 text-sm font-medium text-brand-700 dark:text-brand-300"
              >
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-600/25 border-t-brand-600 dark:border-brand-300/25 dark:border-t-brand-300" />
                Checking your code…
              </p>
            ) : null}
          </div>
        </form>
      </AuthCard>
    </AuthShell>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<"idle" | "verifying" | "done" | "error">(
    "idle",
  );
  const [message, setMessage] = useState<string>("");

  const verify = async () => {
    if (!token) {
      setState("error");
      setMessage("This verification link is missing its token.");
      return;
    }
    setState("verifying");
    try {
      await api.post("/api/v1/auth/verify-email", { token });
      setState("done");
    } catch (caught) {
      setState("error");
      setMessage((caught as ApiError).message);
    }
  };

  return (
    <AuthShell>
      <AuthCard
        title="Email verification"
        description="Confirm your email address to activate your account."
      >
        {state === "done" ? (
          <div className="space-y-4 text-center">
            <div className="flex items-center justify-center gap-2">
              <span className="rounded-full bg-emerald-100 p-2 text-emerald-600">
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </span>
            </div>
            <p className="text-sm font-medium text-emerald-800">
              Your email address is verified. You can now sign in.
            </p>
            <Link to="/login">
              <Button className="w-full sm:w-auto">Go to sign in</Button>
            </Link>
          </div>
        ) : state === "error" ? (
          <div className="space-y-4 text-center">
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {message}
            </p>
            <Link to="/login">
              <Button variant="secondary" className="w-full sm:w-auto">
                Back to sign in
              </Button>
            </Link>
          </div>
        ) : (
          <div className="space-y-4 text-center">
            <p className="text-sm text-slate-600">
              {state === "verifying"
                ? "Verifying…"
                : "Your verification link is ready."}
            </p>
            <Button
              className="w-full sm:w-auto"
              onClick={verify}
              loading={state === "verifying"}
            >
              Verify my email address
            </Button>
          </div>
        )}
      </AuthCard>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") ?? "";
  const [error, setError] = useState<string | null>(null);
  const resetPasswordRequestInFlight = useRef(false);
  const form = useForm<z.infer<typeof resetPasswordSchema>>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token, password: "" },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (resetPasswordRequestInFlight.current) return;
    resetPasswordRequestInFlight.current = true;
    setError(null);
    try {
      await api.post("/api/v1/auth/reset-password", values);
      navigate("/login", { replace: true });
    } catch (caught) {
      setError((caught as ApiError).message);
    } finally {
      resetPasswordRequestInFlight.current = false;
    }
  });

  return (
    <AuthShell immersive>
      <AuthCard
        title="Choose a new password"
        description="Your existing sessions will be signed out."
        immersive
      >
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          {error || !token ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
            >
              {error ??
                "This reset link is missing its token. Request a new password reset link."}
            </div>
          ) : null}
          <FormField
            label="New password"
            htmlFor="password"
            required
            error={form.formState.errors.password?.message}
          >
            <PasswordField
              id="password"
              autoComplete="new-password"
              {...form.register("password")}
            />
          </FormField>
          <Button
            type="submit"
            className="auth-submit group"
            loading={form.formState.isSubmitting}
            disabled={!token || form.formState.isSubmitting}
          >
            Update password
            <ArrowRight className="ml-2 h-5 w-5" aria-hidden />
          </Button>
        </form>
      </AuthCard>
    </AuthShell>
  );
}
