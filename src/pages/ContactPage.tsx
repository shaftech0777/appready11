import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { ErrorBanner, InfoBanner, PrimaryButton, TextField } from '../components/ui/Primitives.tsx';
import { PublicLayout } from '../layouts/PublicLayout.tsx';

export function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('Technical support');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Please enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (message.trim().length < 15) {
      setError('Please share at least a brief message (15+ characters).');
      return;
    }
    setSubmitted(true);
  };

  return (
    <PublicLayout>
      <section className="max-w-3xl mx-auto px-5 sm:px-8 pt-12 pb-16 space-y-8">
        <div className="space-y-3">
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-white tracking-tight">
            Contact AppReady AI
          </h1>
          <p className="text-base text-slate-300 leading-relaxed">
            Reach out about technical setup, self-hosting with Supabase and Groq, or readiness assessment questions.
          </p>
        </div>

        <div className="surface-card rounded-2xl p-7">
          {submitted ? (
            <div className="space-y-4 py-4">
              <div className="flex items-center gap-3 text-[#00E676]">
                <CheckCircle2 className="w-6 h-6 shrink-0" />
                <h2 className="font-display text-xl font-semibold text-white">Message prepared</h2>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                This deployment does not currently connect an outbound email relay for contact forms. You can open an issue on GitHub or review the deployment documentation for setup help.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <a
                  href="https://github.com/shaftech0777/appready11/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-brand rounded-full px-6 py-2.5 text-sm font-bold"
                >
                  Open GitHub Issue
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setMessage('');
                  }}
                  className="text-sm text-slate-300 hover:text-white px-3 py-2 cursor-pointer"
                >
                  Edit message
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {error && <ErrorBanner message={error} />}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="contact-name" className="text-xs font-medium text-slate-300">
                    Full name
                  </label>
                  <TextField
                    id="contact-name"
                    type="text"
                    placeholder="Alex Rivera"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="contact-email" className="text-xs font-medium text-slate-300">
                    Email address
                  </label>
                  <TextField
                    id="contact-email"
                    type="email"
                    placeholder="alex@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-topic" className="text-xs font-medium text-slate-300">
                  Topic
                </label>
                <select
                  id="contact-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="field-input w-full rounded-xl px-4 py-3 text-sm"
                >
                  <option>Technical support</option>
                  <option>Deployment &amp; Supabase setup</option>
                  <option>Compliance rule question</option>
                  <option>Bug report</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-message" className="text-xs font-medium text-slate-300">
                  Message
                </label>
                <textarea
                  id="contact-message"
                  rows={5}
                  placeholder="Describe your question or issue..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="field-input w-full rounded-xl px-4 py-3 text-sm resize-y"
                />
              </div>

              <PrimaryButton type="submit" className="px-7 py-3 text-sm">
                Continue
              </PrimaryButton>
            </form>
          )}
        </div>

        <InfoBanner tone="cyan">
          Looking for environment variables, SQL migrations, or API contracts? Visit{' '}
          <Link to="/documentation" className="underline text-white hover:text-[#00E5FF]">
            Documentation
          </Link>
          .
        </InfoBanner>
      </section>
    </PublicLayout>
  );
}
