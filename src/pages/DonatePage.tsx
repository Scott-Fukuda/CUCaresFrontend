import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Zoomies } from 'ldrs/react';
import 'ldrs/react/Zoomies.css';
import { donationErrorMessage, startDonationCheckout } from '../api';
import { useDonationConfig } from '../hooks/useDonationConfig';
import { formatCents, parseDollarsToCents } from '../utils/donations';

/**
 * Pick an amount, then hand off to Stripe's hosted payment page.
 *
 * The card form is Stripe's, on Stripe's domain: this page only ever sends an
 * amount in cents to our backend, so card numbers never pass through
 * CampusCares at all.
 */
const DonatePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const canceled = searchParams.get('canceled') === '1';

  const { data: config, isLoading, isError } = useDonationConfig();

  // A preset is chosen by default so the button is usable straight away.
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="flex items-start justify-center pt-20" role="status" aria-label="Loading">
        <Zoomies size="80" stroke="5" bgOpacity="0.1" speed="2" color="#B31B1B" />
      </div>
    );
  }

  if (isError || !config) {
    return (
      <div className="max-w-xl mx-auto bg-white p-8 rounded-2xl shadow-lg text-center">
        <h1 className="text-2xl font-bold mb-2">Donate</h1>
        <p className="text-gray-600">We couldn't load the donation page. Please try again later.</p>
      </div>
    );
  }

  if (!config.enabled) {
    return (
      <div className="max-w-xl mx-auto bg-white p-8 rounded-2xl shadow-lg text-center">
        <h1 className="text-2xl font-bold mb-2">Donations are coming soon</h1>
        <p className="text-gray-600">
          Thank you for wanting to support {config.organization}! We aren't accepting online
          donations yet. Check back soon.
        </p>
      </div>
    );
  }

  const presets = config.preset_amounts_cents;
  const activePreset = selectedPreset ?? (customAmount ? null : presets[1] ?? presets[0] ?? null);
  const customCents = customAmount ? parseDollarsToCents(customAmount) : null;
  const amountCents = customAmount ? customCents : activePreset;

  let amountProblem: string | null = null;
  if (customAmount && customCents === null) {
    amountProblem = 'Enter a dollar amount, like 25 or 12.50.';
  } else if (amountCents !== null && amountCents < config.min_amount_cents) {
    amountProblem = `The minimum donation is ${formatCents(config.min_amount_cents)}.`;
  } else if (amountCents !== null && amountCents > config.max_amount_cents) {
    amountProblem = `Online donations are limited to ${formatCents(config.max_amount_cents)}. For a larger gift, please contact us.`;
  }

  const canSubmit = amountCents !== null && !amountProblem && !submitting;

  const handleDonate = async () => {
    if (!canSubmit || amountCents === null) return;
    setSubmitting(true);
    setError(null);
    try {
      const { checkout_url } = await startDonationCheckout(amountCents);
      // Full navigation, not the router: Stripe's page is another site.
      window.location.assign(checkout_url);
    } catch (e) {
      setError(donationErrorMessage(e, 'Could not start checkout. Please try again.'));
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto">
      {config.test_mode && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>Test mode.</strong> No real money will be charged. Use Stripe's test card
          4242 4242 4242 4242 with any future date and any CVC.
        </div>
      )}

      {canceled && (
        <div className="mb-4 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          Your donation was canceled, and you were not charged.
        </div>
      )}

      <div className="bg-white p-6 sm:p-8 rounded-2xl shadow-lg">
        <h1 className="text-3xl font-bold mb-2">Support {config.organization}</h1>
        <p className="text-gray-600 mb-6">
          Your gift helps connect students with service opportunities in the community.
        </p>

        <fieldset>
          <legend className="block text-sm font-semibold text-gray-700 mb-3">Choose an amount</legend>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            {presets.map((cents) => {
              const selected = !customAmount && activePreset === cents;
              return (
                <button
                  key={cents}
                  type="button"
                  onClick={() => {
                    setSelectedPreset(cents);
                    setCustomAmount('');
                    setError(null);
                  }}
                  aria-pressed={selected}
                  className={`py-3 rounded-lg border-2 font-bold text-lg transition-colors ${
                    selected
                      ? 'border-cornell-red bg-cornell-red text-white'
                      : 'border-gray-200 text-gray-800 hover:border-cornell-red'
                  }`}
                >
                  {formatCents(cents, { compact: true })}
                </button>
              );
            })}
          </div>
        </fieldset>

        <label htmlFor="custom-amount" className="block text-sm font-semibold text-gray-700 mb-2">
          Or enter a custom amount
        </label>
        <div className="relative mb-2">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">$</span>
          <input
            id="custom-amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={customAmount}
            onChange={(e) => {
              setCustomAmount(e.target.value);
              setError(null);
            }}
            aria-invalid={Boolean(customAmount && amountProblem)}
            aria-describedby="amount-help"
            className={`w-full pl-7 pr-3 py-3 border rounded-lg text-lg focus:outline-none focus:ring-2 focus:ring-cornell-red ${
              customAmount && amountProblem ? 'border-red-400' : 'border-gray-300'
            }`}
          />
        </div>
        <p id="amount-help" className={`text-sm mb-6 ${amountProblem ? 'text-red-600' : 'text-gray-500'}`}>
          {amountProblem ??
            `Between ${formatCents(config.min_amount_cents, { compact: true })} and ${formatCents(config.max_amount_cents, { compact: true })}.`}
        </p>

        <button
          type="button"
          onClick={handleDonate}
          disabled={!canSubmit}
          className="w-full bg-cornell-red text-white py-3 rounded-lg font-bold text-lg hover:bg-red-800 transition-colors disabled:bg-red-300 disabled:cursor-not-allowed"
        >
          {submitting
            ? 'Redirecting to secure checkout...'
            : amountCents !== null && !amountProblem
              ? `Donate ${formatCents(amountCents)}`
              : 'Donate'}
        </button>

        {error && (
          <p className="mt-3 text-sm text-red-600 font-semibold" role="alert">
            {error}
          </p>
        )}

        <p className="mt-4 text-xs text-gray-500 text-center">
          You'll enter your card details on Stripe's secure payment page. CampusCares never sees
          or stores your card number. A tax receipt will be emailed to you.
        </p>

        <p className="mt-6 pt-4 border-t text-sm text-gray-600">{config.tax_deductible_statement}</p>
      </div>
    </div>
  );
};

export default DonatePage;
