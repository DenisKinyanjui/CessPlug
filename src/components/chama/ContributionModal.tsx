import { FormEvent, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle, Phone, X } from 'lucide-react';
import { cancelChamaPayment, checkPaymentStatus } from '../../services/mpesaApi';
import { initiateChamaContribution } from '../../services/chamaApi';

interface ContributionModalProps {
  chamaId: string;
  chamaName: string;
  expectedAmount: number;
  phoneNumber?: string;
  pendingCheckoutRequestId?: string;
  pendingCancellationRequested?: boolean;
  onPaymentStarted: (checkoutRequestId: string) => void;
  onPaymentFailed: () => void | Promise<void>;
  onClose: () => void;
  onPaymentSuccess: () => Promise<void>;
}

const normalizeKenyanPhone = (value: string) => {
  const digits = value.replace(/\D/g, '');
  if (/^(07|01)\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^254(7|1)\d{8}$/.test(digits)) return digits;
  return null;
};

const ContributionModal = ({
  chamaId,
  chamaName,
  expectedAmount,
  phoneNumber = '',
  pendingCheckoutRequestId,
  pendingCancellationRequested = false,
  onPaymentStarted,
  onPaymentFailed,
  onClose,
  onPaymentSuccess
}: ContributionModalProps) => {
  const [amount, setAmount] = useState(String(expectedAmount));
  const [phone, setPhone] = useState(phoneNumber);
  const [checkoutRequestId, setCheckoutRequestId] = useState(pendingCheckoutRequestId || '');
  const [status, setStatus] = useState<'idle' | 'pending' | 'completed' | 'failed'>(
    pendingCheckoutRequestId ? 'pending' : 'idle'
  );
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [cancellingPayment, setCancellingPayment] = useState(false);
  const [cancellationRequested, setCancellationRequested] = useState(pendingCancellationRequested);
  const successHandled = useRef(false);
  const pollingInProgress = useRef(false);

  useEffect(() => {
    if (status !== 'pending' || !checkoutRequestId) return;

    let active = true;
    const pollStatus = async () => {
      if (pollingInProgress.current) return;
      pollingInProgress.current = true;
      try {
        const result = await checkPaymentStatus(checkoutRequestId);
        if (!active || !result.success || !result.data) return;
        if (result.data.cancellationRequested) setCancellationRequested(true);
        if (result.data.status === 'completed') {
          setStatus('completed');
          setReceipt(result.data.mpesaReceiptNumber || '');
          if (!successHandled.current) {
            successHandled.current = true;
            await onPaymentSuccess();
          }
        } else if (result.data.status === 'failed') {
          setStatus('failed');
          setError(result.data.failureReason || 'The payment was not completed. You can try again.');
          void onPaymentFailed();
        }
      } catch {
        if (active) setError('We could not check the payment status just now. We will keep checking.');
      } finally {
        pollingInProgress.current = false;
      }
    };

    void pollStatus();
    const intervalId = window.setInterval(() => void pollStatus(), 15000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [checkoutRequestId, onPaymentFailed, onPaymentSuccess, status]);

  const handleCancelPayment = async () => {
    if (!checkoutRequestId || cancellingPayment || cancellationRequested) return;

    setCancellingPayment(true);
    setError('');
    try {
      const result = await cancelChamaPayment(checkoutRequestId);
      if (result.data?.status === 'completed') {
        setStatus('completed');
        setReceipt(result.data.mpesaReceiptNumber || '');
        if (!successHandled.current) {
          successHandled.current = true;
          await onPaymentSuccess();
        }
      } else if (result.data?.status === 'failed') {
        setStatus('failed');
        setError(result.data.failureReason || result.message || 'The payment was not completed.');
        await onPaymentFailed();
      } else {
        setCancellationRequested(true);
      }
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : 'Could not request payment cancellation. Try again.');
    } finally {
      setCancellingPayment(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && status !== 'pending' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, status, submitting]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');

    const numericAmount = Number(amount);
    if (!Number.isSafeInteger(numericAmount) || numericAmount <= 0) {
      setError('Enter a valid contribution amount.');
      return;
    }
    if (numericAmount !== expectedAmount) {
      setError(`Your contribution for this week must be KSh ${expectedAmount}.`);
      return;
    }

    const normalizedPhone = normalizeKenyanPhone(phone);
    if (!normalizedPhone) {
      setError('Enter a valid Kenyan number, such as 0712345678 or 254712345678.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await initiateChamaContribution(chamaId, {
        amount: numericAmount,
        phoneNumber: normalizedPhone
      });
      if (!response.success || !response.data?.checkoutRequestId) {
        throw new Error(response.message || 'We could not start the M-Pesa payment.');
      }
      setCheckoutRequestId(response.data.checkoutRequestId);
      onPaymentStarted(response.data.checkoutRequestId);
      setStatus('pending');
    } catch (requestError) {
      const responseData = typeof requestError === 'object' && requestError !== null && 'response' in requestError
        ? (requestError as { response?: { data?: { data?: { checkoutRequestId?: string } } } }).response?.data?.data
        : undefined;
      if (responseData?.checkoutRequestId) {
        setCheckoutRequestId(responseData.checkoutRequestId);
        onPaymentStarted(responseData.checkoutRequestId);
        setStatus('pending');
        return;
      }
      const message = requestError instanceof Error ? requestError.message : 'We could not start the M-Pesa payment.';
      setError(message);
      setStatus('failed');
      void onPaymentFailed();
    } finally {
      setSubmitting(false);
    }
  };

  const retry = () => {
    setStatus('idle');
    setCheckoutRequestId('');
    setError('');
    setReceipt('');
    successHandled.current = false;
    void onPaymentFailed();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && status !== 'pending' && !submitting) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="contribution-title"
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl sm:p-6"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id="contribution-title" className="text-xl font-bold text-gray-900">Make Contribution</h2>
            <p className="mt-1 text-sm text-gray-600">{chamaName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close contribution window"
            className="rounded-full p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        {status === 'completed' ? (
          <div className="rounded-lg border border-green-200 bg-green-50 p-5 text-center" role="status">
            <CheckCircle className="mx-auto mb-3 text-green-600" size={40} />
            <h3 className="font-semibold text-green-900">Contribution received</h3>
            <p className="mt-2 text-sm text-green-800">
              KSh {expectedAmount.toLocaleString()} has been confirmed for {chamaName}.
            </p>
            {receipt && <p className="mt-2 text-sm text-green-800">M-Pesa receipt: <strong>{receipt}</strong></p>}
            <button type="button" onClick={onClose} className="mt-5 w-full rounded-lg bg-green-600 px-4 py-3 font-semibold text-white hover:bg-green-700">
              Done
            </button>
          </div>
        ) : status === 'pending' ? (
          <div className="rounded-lg border border-orange-200 bg-orange-50 p-5 text-center" role="status">
            <Phone className="mx-auto mb-3 text-orange-600" size={36} />
            <h3 className="font-semibold text-orange-900">Check your phone</h3>
            <p className="mt-2 text-sm text-orange-800">
              Enter your M-Pesa PIN to authorize KSh {expectedAmount.toLocaleString()} for {chamaName}.
              Your contribution will be recorded after M-Pesa confirms payment.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2 text-sm text-orange-700">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-orange-600 border-t-transparent" aria-hidden="true" />
              Waiting for payment confirmation…
            </div>
            {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
            <p className="mt-3 text-xs text-orange-800">
              {cancellationRequested
                ? 'Cancellation requested. To stop the charge, cancel the M-Pesa prompt on your phone. We will update this status when M-Pesa confirms.'
                : 'You can request cancellation below. To stop the charge immediately, also cancel the M-Pesa prompt on your phone.'}
            </p>
            {cancellationRequested && (
              <p className="mt-2 text-sm font-medium text-orange-900" role="status">
                Cancellation requested; waiting for M-Pesa to confirm.
              </p>
            )}
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => void handleCancelPayment()}
                disabled={cancellingPayment || cancellationRequested || checkingStatus}
                className="flex-1 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {cancellingPayment
                  ? 'Requesting…'
                  : cancellationRequested
                    ? 'Cancellation requested'
                    : 'Cancel Payment'}
              </button>
              <button
                type="button"
                disabled={checkingStatus}
                onClick={async () => {
                  setCheckingStatus(true);
                  setError('');
                  try {
                    const result = await checkPaymentStatus(checkoutRequestId);
                    if (result.data?.cancellationRequested) setCancellationRequested(true);
                    if (result.data?.status === 'failed') {
                      setStatus('failed');
                      setError(result.data.failureReason || 'The payment was not completed. You can try again.');
                      await onPaymentFailed();
                    } else if (result.data?.status === 'completed') {
                      setStatus('completed');
                      setReceipt(result.data.mpesaReceiptNumber || '');
                      if (!successHandled.current) {
                        successHandled.current = true;
                        await onPaymentSuccess();
                      }
                    } else {
                      setError('M-Pesa is still processing the request. Check again in a moment. To stop the charge, cancel the prompt on your phone.');
                    }
                  } catch {
                    setError('We could not confirm the status yet. Please try checking again shortly.');
                  } finally {
                    setCheckingStatus(false);
                  }
                }}
                className="flex-1 rounded-lg border border-orange-300 px-4 py-2 text-sm font-medium text-orange-900 hover:bg-orange-100 disabled:cursor-wait disabled:opacity-60"
              >
                {checkingStatus ? 'Checking…' : 'Check M-Pesa status'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <div className="mb-4 rounded-lg bg-orange-50 p-4">
              <h3 className="mb-3 text-sm font-semibold text-orange-900">Contribution summary</h3>
              <div className="flex justify-between gap-4 text-sm text-orange-900">
                <span>Chama group</span><span className="text-right font-medium">{chamaName}</span>
              </div>
              <div className="mt-2 flex justify-between gap-4 text-sm text-orange-900">
                <span>Amount due</span><span className="font-bold">KSh {expectedAmount.toLocaleString()}</span>
              </div>
              <div className="mt-2 flex justify-between gap-4 text-sm text-orange-900">
                <span>M-Pesa phone</span><span className="text-right font-medium">{phone || 'Add your phone number below'}</span>
              </div>
            </div>

            <label htmlFor="contribution-amount" className="mb-1 block text-sm font-medium text-gray-700">Contribution amount (KSh)</label>
            <input
              id="contribution-amount"
              type="number"
              min="1"
              step="1"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="mb-1 w-full rounded-lg border border-gray-300 px-3 py-3 text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200"
              required
            />
            <p className="mb-4 text-xs text-gray-500">The weekly contribution is fixed by your Chama group.</p>

            <label htmlFor="contribution-phone" className="mb-1 block text-sm font-medium text-gray-700">M-Pesa phone number</label>
            <input
              id="contribution-phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="07XXXXXXXX"
              className="mb-4 w-full rounded-lg border border-gray-300 px-3 py-3 text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200"
              required
            />

            {error && (
              <div className="mb-4 flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                <AlertCircle size={18} className="mt-0.5 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex gap-3">
              <button type="button" onClick={onClose} disabled={submitting} className="flex-1 rounded-lg border border-gray-300 px-4 py-3 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-3 font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60">
                {submitting && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />}
                {submitting ? 'Starting…' : 'Pay with M-Pesa'}
              </button>
            </div>
          </form>
        )}

        {status === 'failed' && (
          <div className="mt-4 flex flex-col gap-3">
            <div className="flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              <AlertCircle size={18} className="mt-0.5 flex-shrink-0" />
              <span>{error || 'The payment could not be completed. Please try again.'}</span>
            </div>
            <button type="button" onClick={retry} className="w-full rounded-lg bg-orange-500 px-4 py-3 font-semibold text-white hover:bg-orange-600">
              Try again
            </button>
          </div>
        )}
      </section>
    </div>
  );
};

export default ContributionModal;
