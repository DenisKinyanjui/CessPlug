import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../store/store';
import { setSelectedChama, setEligibility, setChamaLoading } from '../store/slices/chamaSlice';
import chamaApi from '../services/chamaApi';
import { ArrowLeft, AlertCircle, CheckCircle, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import ContributionModal from '../components/chama/ContributionModal';

interface ChamaDetailProps {
  embedded?: boolean;
}

const ChamaDetail = ({ embedded = false }: ChamaDetailProps) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { selectedChama, eligibility, loading } = useSelector((state: RootState) => state.chama);
  const { user: currentUser, logout } = useAuth();
  const [localError, setLocalError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [isContributionModalOpen, setIsContributionModalOpen] = useState(false);
  const [pendingCheckoutRequestId, setPendingCheckoutRequestId] = useState<string | null>(null);

  const fetchDetails = useCallback(async (showLoading = true) => {
    if (!id) return;
    try {
      if (showLoading) dispatch(setChamaLoading(true));
      setLocalError(null);
      const [groupData, eligibilityData] = await Promise.all([
        chamaApi.getChamaById(id),
        chamaApi.checkChamaEligibility(id)
      ]);
      dispatch(setSelectedChama(groupData));
      dispatch(setEligibility(eligibilityData));
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && (err.response?.status === 401 || err.response?.status === 403)) {
        logout();
        navigate('/auth/login');
        return;
      }
      if (showLoading) setLocalError(err instanceof Error ? err.message : 'Failed to load chama group details');
      else setRefreshError('The latest Chama payment status could not be refreshed. Please check again shortly.');
    } finally {
      if (showLoading) dispatch(setChamaLoading(false));
    }
  }, [id, dispatch, navigate, logout]);

  useEffect(() => {
    if (!id) {
      navigate('/profile?section=chamas');
      return;
    }
    void fetchDetails();
  }, [id, navigate, fetchDetails]);

  const handleContributionSuccess = useCallback(async () => {
    setPendingCheckoutRequestId(null);
    setRefreshError(null);
    await fetchDetails(false);
  }, [fetchDetails]);

  const handlePaymentFailed = useCallback(async () => {
    setPendingCheckoutRequestId(null);
    await fetchDetails(false);
  }, [fetchDetails]);

  if (loading || (!localError && selectedChama && selectedChama._id !== id)) {
    return (
      <div className={`flex justify-center items-center ${embedded ? 'min-h-64 py-12' : 'min-h-screen'}`}>
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-orange-500"></div>
      </div>
    );
  }

  if (localError || !selectedChama || selectedChama._id !== id) {
    return (
      <div className={embedded ? 'py-4' : 'max-w-4xl mx-auto px-4 py-8'}>
        <button
          onClick={() => navigate('/profile?section=chamas')}
          className="flex items-center gap-2 text-orange-600 hover:text-orange-700 mb-6"
        >
          <ArrowLeft size={20} />
          Back to My Chamas
        </button>
        {localError && (
          <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-lg p-4">
            <AlertCircle className="text-red-600" />
            <p className="text-red-700">{localError}</p>
          </div>
        )}
      </div>
    );
  }

  const currentMember = selectedChama.members?.find((member) => {
    const memberUserId = typeof member.userId === 'string' ? member.userId : member.userId?._id;
    return memberUserId === currentUser?._id;
  });
  const currentContribution = selectedChama.currentUserContribution;
  const activeCheckoutRequestId = pendingCheckoutRequestId || selectedChama.pendingPayment?.checkoutRequestId;
  const hasPendingPayment = Boolean(activeCheckoutRequestId);

  return (
    <div className={embedded ? 'py-2' : 'max-w-4xl mx-auto px-4 py-8'}>
      {/* Back Button */}
      <button
        onClick={() => navigate('/profile?section=chamas')}
        className="flex items-center gap-2 text-orange-600 hover:text-orange-700 mb-6 font-medium"
      >
        <ArrowLeft size={20} />
        Back to My Chamas
      </button>

      {/* Header */}
      <div className="bg-gradient-to-r from-orange-500 to-orange-600 rounded-lg p-6 mb-6 text-white">
        <h1 className="text-3xl font-bold mb-2">{selectedChama.name}</h1>
        <p className="text-orange-100">{selectedChama.description || 'Group-based rotating purchase system'}</p>
      </div>

      {refreshError && (
        <div className="mb-5 rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800" role="status">
          {refreshError}
        </div>
      )}

      {selectedChama.status === 'active' && currentMember && (
        <section className="mb-6 rounded-lg border border-orange-200 bg-white p-5 shadow-sm" aria-labelledby="contribution-heading">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 id="contribution-heading" className="text-lg font-bold text-gray-900">This week’s contribution</h2>
              <p className="mt-1 text-sm text-gray-600">
                {currentContribution?.paid
                  ? `Paid${currentContribution.paidAt ? ` on ${new Date(currentContribution.paidAt).toLocaleDateString()}` : ''}`
                  : hasPendingPayment ? 'Payment awaiting M-Pesa confirmation' : `KSh ${selectedChama.weeklyContribution.toLocaleString()} due`}
              </p>
            </div>
            {!currentContribution?.paid && (
              <button
                type="button"
                onClick={() => setIsContributionModalOpen(true)}
                className="w-full rounded-lg bg-green-600 px-5 py-3 font-bold text-white transition-colors hover:bg-green-700 sm:w-auto"
              >
                {hasPendingPayment ? 'Check Payment Status' : 'Make Contribution'}
              </button>
            )}
          </div>
          {selectedChama.currentWeekStats && (
            <div className="mt-5">
              <div className="mb-2 flex justify-between text-sm text-gray-600">
                <span>Group contribution progress</span>
                <span>
                  KSh {selectedChama.currentWeekStats.totalContributed.toLocaleString()} / KSh {selectedChama.currentWeekStats.expectedTotal.toLocaleString()}
                </span>
              </div>
              <div
                className="h-2.5 overflow-hidden rounded-full bg-gray-200"
                role="progressbar"
                aria-label="Group contribution progress"
                aria-valuenow={selectedChama.currentWeekStats.contributionPercentage}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-green-500 transition-[width]"
                  style={{ width: `${Math.min(100, selectedChama.currentWeekStats.contributionPercentage)}%` }}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Eligibility Alert */}
      {eligibility && (
        <div
          className={`mb-6 rounded-lg p-4 flex items-start gap-3 ${
            eligibility.eligible
              ? 'bg-green-50 border border-green-200'
              : 'bg-yellow-50 border border-yellow-200'
          }`}
        >
          {eligibility.eligible ? (
            <>
              <CheckCircle className="text-green-600 flex-shrink-0 mt-0.5" size={20} />
              <div>
                <h3 className="font-semibold text-green-800">You are eligible to redeem!</h3>
                <p className="text-green-700 text-sm">
                  You can redeem up to <span className="font-bold">KSH {eligibility.maxRedemptionAmount}</span> from the group pool this turn.
                </p>
                <p className="text-green-600 text-xs mt-1">
                  Pool: KSH {eligibility.totalAllowance} ({selectedChama.members?.length || 0} members × KSH {selectedChama.weeklyContribution} each)
                  {eligibility.alreadyRedeemed && eligibility.alreadyRedeemed > 0 && ` · KSH ${eligibility.alreadyRedeemed} already used`}
                </p>
              </div>
            </>
          ) : (
            <>
              <AlertCircle className="text-yellow-600 flex-shrink-0 mt-0.5" size={20} />
              <div>
                <h3 className="font-semibold text-yellow-800">Not eligible for redemption</h3>
                <p className="text-yellow-700 text-sm">{eligibility.reason}</p>
              </div>
            </>
          )}
        </div>
      )}

      {/* Group Stats */}
      {selectedChama.status === 'active' && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
          <div className="bg-white rounded-lg p-4 border border-gray-200">
            <div className="text-sm text-gray-600">Current Week</div>
            <div className="text-2xl font-bold text-gray-900">{selectedChama.currentWeek}/10</div>
          </div>
          <div className="bg-white rounded-lg p-4 border border-gray-200">
            <div className="text-sm text-gray-600">Current Turn Position</div>
            <div className="text-2xl font-bold text-gray-900">{selectedChama.currentTurnPosition}</div>
          </div>
          <div className="bg-white rounded-lg p-4 border border-gray-200">
            <div className="text-sm text-gray-600">Weekly Contribution</div>
            <div className="text-2xl font-bold text-gray-900">KSH {selectedChama.weeklyContribution}</div>
          </div>
          <div className="bg-white rounded-lg p-4 border border-gray-200">
            <div className="text-sm text-gray-600">Total Members</div>
            <div className="text-2xl font-bold text-gray-900">{selectedChama.members?.length || 0}</div>
          </div>
          <div className="bg-white rounded-lg p-4 border border-green-200 bg-green-50">
            <div className="text-sm text-green-700">Total Redeemable Pool</div>
            <div className="text-2xl font-bold text-green-800">
              KSH {selectedChama.weeklyContribution * (selectedChama.members?.length || 0)}
            </div>
          </div>
        </div>
      )}

      {/* Members Section */}
      <div className="bg-white rounded-lg shadow-md overflow-hidden mb-8">
        <div className="bg-gray-50 px-6 py-4 border-b border-gray-200">
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Users size={24} />
            Group Members
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-100 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Position</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Member Name</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Status</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Turn Indicator</th>
              </tr>
            </thead>
            <tbody>
              {selectedChama.members?.map((member) => (
                <tr
                  key={typeof member.userId === 'object' ? member.userId._id : member.userId}
                  className={
                    selectedChama.currentTurnPosition === member.position
                      ? 'bg-green-50 border-b border-gray-200'
                      : 'border-b border-gray-200'
                  }
                >
                  <td className="px-6 py-4 text-sm font-bold text-gray-900">{member.position}</td>
                  <td className="px-6 py-4 text-sm text-gray-900">
                    {typeof member.userId === 'object' ? member.userId?.name || member.userName || 'User' : member.userName || 'User'}
                    {currentUser && typeof member.userId === 'object' && member.userId?._id === currentUser._id && ' (You)'}
                  </td>
                  <td className="px-6 py-4 text-sm">
                    <span className="inline-block px-3 py-1 rounded-full text-xs font-medium bg-orange-100 text-orange-800">
                      Active
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    {selectedChama.currentTurnPosition === member.position ? (
                      <div className="flex items-center gap-2">
                        <CheckCircle className="text-green-600" size={18} />
                        <span className="text-sm font-semibold text-green-600">Your Turn</span>
                      </div>
                    ) : (
                      <span className="text-sm text-gray-500">Waiting</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selectedChama.contributionHistory && selectedChama.contributionHistory.length > 0 && (
        <section className="mb-8 overflow-hidden rounded-lg bg-white shadow-md" aria-labelledby="contribution-history-heading">
          <div className="border-b border-gray-200 bg-gray-50 px-6 py-4">
            <h2 id="contribution-history-heading" className="text-xl font-bold text-gray-900">Your Contribution History</h2>
          </div>
          <ul className="divide-y divide-gray-200">
            {selectedChama.contributionHistory.map((contribution) => (
              <li key={contribution._id} className="flex flex-col justify-between gap-1 px-6 py-4 sm:flex-row sm:items-center">
                <div>
                  <p className="font-medium text-gray-900">Week {contribution.weekNumber} · KSh {contribution.amount.toLocaleString()}</p>
                  <p className="text-sm text-gray-500">{new Date(contribution.paidAt || contribution.createdAt).toLocaleString()}</p>
                </div>
                <div className="text-sm sm:text-right">
                  <p className={contribution.paid ? 'font-medium text-green-700' : 'font-medium text-gray-600'}>
                    {contribution.paid ? 'Paid' : 'Unpaid'}
                  </p>
                  {contribution.transactionId && <p className="text-gray-500">M-Pesa: {contribution.transactionId}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Action Buttons */}
      {selectedChama.status === 'active' && eligibility?.eligible && (
        <div className="flex gap-4">
          <button
            onClick={() => navigate('/products')}
            className="flex-1 bg-orange-500 hover:bg-orange-600 text-white font-bold py-3 px-6 rounded-lg transition-colors"
          >
            Browse Products to Redeem
          </button>
        </div>
      )}

      {selectedChama.status !== 'active' && (
        <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
          <p className="text-orange-800">
            This chama group is not currently active. Check back later when the group is activated.
          </p>
        </div>
      )}

      {isContributionModalOpen && currentMember && (
        <ContributionModal
          chamaId={selectedChama._id}
          chamaName={selectedChama.name}
          expectedAmount={selectedChama.weeklyContribution}
          phoneNumber={currentUser?.phone || (typeof currentMember.userId === 'object' ? currentMember.userId.phone : '')}
          pendingCheckoutRequestId={activeCheckoutRequestId || undefined}
          pendingCancellationRequested={Boolean(selectedChama.pendingPayment?.cancelRequestedAt)}
          onPaymentStarted={setPendingCheckoutRequestId}
          onPaymentFailed={handlePaymentFailed}
          onClose={() => setIsContributionModalOpen(false)}
          onPaymentSuccess={handleContributionSuccess}
        />
      )}
    </div>
  );
};

export default ChamaDetail;
