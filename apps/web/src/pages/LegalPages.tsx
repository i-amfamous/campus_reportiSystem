import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, FileText, ShieldCheck } from 'lucide-react';
import { Button, Card, CardBody } from '../components/ui';

type LegalSection = {
  title: string;
  paragraphs: string[];
  bullets?: string[];
  link?: { label: string; href: string };
};

const privacySections: LegalSection[] = [
  {
    title: 'Information this service uses',
    paragraphs: [
      'Campus Resolve uses information needed to create and protect your account and to handle reports. The institution operating this service controls how that information is used.',
    ],
    bullets: [
      'Account details such as your name, institutional email address, optional student ID, phone number and contact preference.',
      'Sign-in and security records, including verification and password-reset activity, last sign-in time and audit events. Security logs may include your IP address and browser details.',
      'Anonymous visitor analytics: page views are recorded with the page address, your IP address, browser details and a one-way hash of a random browser identifier. The identifier is not linked to your account and is used only to count visits and understand which pages are used.',
      'Reports and follow-up messages, which may include a subject, description, course or assessment references, contact details, attachments, status changes and feedback.',
    ],
  },
  {
    title: 'Why information is used',
    paragraphs: [
      'Information is used to verify accounts, route reports to the appropriate department, communicate with you, track progress, protect the service from misuse and keep an accountable record of actions. Aggregated or de-identified information may be used to understand service performance.',
    ],
  },
  {
    title: 'Who can see it',
    paragraphs: [
      'Reports are available to the staff assigned to handle them and other authorised institutional staff who need access for support, supervision or administration. Account and security information is available to authorised administrators. Reports are not public.',
      'The service may rely on hosting, database, email-delivery and sign-in providers to operate. Those providers process information only as needed to provide their services and under the arrangements selected by the institution.',
    ],
  },
  {
    title: 'Your choices and requests',
    paragraphs: [
      'You can update your name, phone number and contact preference in your account settings. Your institutional email address and student ID may be managed by the institution. Contact the institution through its support channel to ask for access to or correction of your information, or to make a privacy request.',
      'Deleting an account does not automatically erase reports, messages or audit records. The institution may retain those records under its recordkeeping requirements, and the account deletion flow explains what remains before you confirm.',
    ],
  },
  {
    title: 'Storage and protection',
    paragraphs: [
      'The institution sets applicable retention periods for account, report and audit records. Access is restricted by account roles and permissions. No online service can promise that every transmission or storage system is risk-free, so please avoid including sensitive information that is not needed to handle your report.',
    ],
  },
  {
    title: 'Contact',
    paragraphs: [
      'For questions about information in Campus Resolve, contact your institution’s support team at help.acad@live.famoustech.edu.gh. For general information about data protection in Ghana, see the Data Protection Commission resources.',
    ],
    link: { label: 'Data Protection Commission: information for individuals', href: 'https://dpc.gov.gh/for-individuals/' },
  },
];

const termsSections: LegalSection[] = [
  {
    title: 'Using Campus Resolve',
    paragraphs: [
      'Campus Resolve is a service for authorised students and staff to submit academic or administrative reports, communicate with the responsible team and follow progress. You must use an account assigned to you and provide accurate information.',
    ],
  },
  {
    title: 'Your account',
    paragraphs: [
      'Keep your password and verification codes private. You are responsible for activity carried out through your account. Tell the institution’s support team if you think someone else has accessed it. Do not impersonate another person, share an account or try to access records outside your permissions.',
    ],
  },
  {
    title: 'Reports and messages',
    paragraphs: [
      'Submit reports in good faith and keep messages relevant, respectful and accurate. Include only information needed to explain the issue. Do not upload unlawful material, malicious files, information you have no right to share or another person’s sensitive information unless it is necessary and appropriate for the institution to handle the report.',
      'You give the institution permission to use the information and files you submit to review, route, investigate and respond to the report, maintain the service record and meet its institutional responsibilities. Access is limited to authorised people involved in those activities.',
    ],
  },
  {
    title: 'Institutional decisions',
    paragraphs: [
      'Campus Resolve records and tracks the handling of an issue. It does not determine academic outcomes or replace the institution’s policies, procedures or authorised decision-makers. If a matter is urgent or involves immediate safety, contact the appropriate campus or emergency service directly instead of relying on this platform.',
    ],
  },
  {
    title: 'Acceptable use and access',
    paragraphs: [
      'Do not disrupt the service, bypass security controls, introduce malware, misuse another person’s information or use the platform for unlawful or abusive activity. The institution may limit or suspend access when needed to protect users, records or the service, subject to its applicable procedures.',
    ],
  },
  {
    title: 'Availability and changes',
    paragraphs: [
      'The service may be unavailable during maintenance or because of events outside the operator’s control. Features and these terms may change as the institution updates its processes. The current version will be published on this page.',
    ],
  },
  {
    title: 'Questions',
    paragraphs: [
      'For help using the service, contact help.acad@live.famoustech.edu.gh or visit the Help and FAQ page.',
    ],
  },
];

function LegalDocument({
  title,
  summary,
  icon: Icon,
  sections,
}: {
  title: string;
  summary: string;
  icon: typeof FileText;
  sections: LegalSection[];
}) {
  return (
    <div className="mx-auto max-w-4xl px-5 py-14 sm:px-8 sm:py-20">
      <Link
        to="/register"
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to create account
      </Link>

      <div className="mt-8 flex items-start gap-4 sm:mt-10">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
          <Icon className="h-6 w-6" aria-hidden />
        </span>
        <div>
          <p className="text-sm font-semibold text-brand-700 dark:text-brand-300">Campus Resolve · Account information</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.04em] text-slate-950 dark:text-white sm:text-5xl">
            {title}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 dark:text-slate-300">
            {summary}
          </p>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Last updated December 14, 2026</p>
        </div>
      </div>

      <Card className="mt-10 border-slate-200/80 shadow-sm dark:border-slate-800">
        <CardBody className="divide-y divide-slate-200 p-6 dark:divide-slate-800 sm:p-10">
          {sections.map((section) => (
            <section key={section.title} className="py-6 first:pt-0 last:pb-0">
              <h2 className="text-lg font-semibold tracking-tight text-slate-950 dark:text-white">
                {section.title}
              </h2>
              <div className="mt-3 space-y-3 text-sm leading-7 text-slate-600 dark:text-slate-300 sm:text-base">
                {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              </div>
              {section.bullets ? (
                <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-600 dark:text-slate-300 sm:text-base">
                  {section.bullets.map((item) => <li key={item}>{item}</li>)}
                </ul>
              ) : null}
              {section.link ? (
                <a
                  href={section.link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-flex text-sm font-semibold text-brand-700 underline underline-offset-4 hover:text-brand-900 dark:text-brand-300 dark:hover:text-white"
                >
                  {section.link.label}
                </a>
              ) : null}
            </section>
          ))}
        </CardBody>
      </Card>

      <div className="mt-8 flex flex-col gap-4 rounded-2xl border border-brand-200 bg-brand-50/70 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-brand-900/70 dark:bg-brand-950/30">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-700 dark:text-brand-300" aria-hidden />
          <p className="text-sm leading-6 text-slate-700 dark:text-slate-200">
            You can review these details again before creating your account.
          </p>
        </div>
        <Link to="/register" className="shrink-0">
          <Button variant="secondary">
            Continue to sign up <ArrowRight className="ml-1 h-4 w-4" aria-hidden />
          </Button>
        </Link>
      </div>
    </div>
  );
}

export function PrivacyNoticePage() {
  return (
    <LegalDocument
      title="Privacy notice"
      summary="How the institution operating Campus Resolve uses account details, reports and service records to provide the reporting service."
      icon={ShieldCheck}
      sections={privacySections}
    />
  );
}

export function UsageTermsPage() {
  return (
    <LegalDocument
      title="Usage terms"
      summary="The rules for creating an account and using Campus Resolve to report issues and follow their progress."
      icon={FileText}
      sections={termsSections}
    />
  );
}
