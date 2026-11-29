import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as api from '../api';
import { signOut } from '../firebase-config';

/**
 * Where someone lands when they have proven who they are but are not on the
 * approved list: nonprofit staff, community partners, alumni.
 *
 * They are signed in to Firebase at this point and nothing else. The request
 * below goes out with their token, and the backend reads the address off that
 * token rather than from this form, so a request is always for an address the
 * person filling it in has proven they control.
 */
const RequestAccessPage: React.FC = () => {
  const navigate = useNavigate();
  const [existing, setExisting] = useState<api.AccessRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', about: '', connection: '' });

  useEffect(() => {
    let active = true;

    api
      .getMyAccessRequest()
      .then((request) => {
        if (!active) return;
        setExisting(request);
        if (request) {
          setForm({
            name: request.name || '',
            about: request.about || '',
            connection: request.connection || '',
          });
        }
      })
      .catch(() => {
        // Non-fatal: they can still file one.
      })
      .finally(() => active && setLoading(false));

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const saved = await api.submitAccessRequest({
        name: form.name.trim(),
        about: form.about.trim(),
        connection: form.connection.trim(),
      });
      setExisting(saved);
    } catch (err: any) {
      setError(err.message || 'Could not submit your request.');
    } finally {
      setSubmitting(false);
    }
  };

  const leave = async () => {
    await signOut();
    navigate('/', { replace: true });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-600">Loading...</p>
      </div>
    );
  }

  const pending = existing?.status === 'pending';
  const denied = existing?.status === 'denied';

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-lg p-8">
        <img src="/logo.webp" alt="CampusCares" className="h-14 w-14 mx-auto mb-4 object-contain" />

        {pending ? (
          <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-800">Request received</h1>
            <p className="text-gray-600 mt-3">
              Thanks, {existing?.name}. Our team will review your request and email{' '}
              <span className="font-medium">{existing?.email}</span> with a decision.
            </p>
            <p className="text-sm text-gray-500 mt-4">
              You can close this page — there's nothing else to do.
            </p>
            <button
              onClick={leave}
              className="mt-6 px-5 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
            >
              Back to home
            </button>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-gray-800 text-center">Request access</h1>
            <p className="text-gray-600 mt-2 mb-6 text-center">
              {denied
                ? 'Your previous request was not approved. You can send another with more detail.'
                : "Your email isn't on our approved list yet. Tell us who you are and we'll take a look."}
            </p>

            {error && (
              <div className="mb-4 p-3 bg-red-100 border border-red-300 text-red-700 rounded-lg text-sm">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Your Name *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red"
                  placeholder="Full name"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Who are you? *
                </label>
                <textarea
                  value={form.about}
                  onChange={(e) => setForm({ ...form, about: e.target.value })}
                  required
                  rows={4}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red"
                  placeholder="Your role and organization, and why you'd like access to CampusCares."
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Do you know anyone on the CampusCares team? (Optional)
                </label>
                <input
                  type="text"
                  value={form.connection}
                  onChange={(e) => setForm({ ...form, connection: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red"
                  placeholder="Their name, and how you know them"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Not required, but it helps us place you faster.
                </p>
              </div>

              <div className="flex justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={leave}
                  className="text-sm text-gray-600 hover:text-gray-800"
                >
                  Cancel and sign out
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2 bg-cornell-red text-white rounded-lg font-semibold hover:bg-red-800 transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Sending...' : 'Send request'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

export default RequestAccessPage;
