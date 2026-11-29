import React, { useState, useEffect } from 'react';
import { User, Opportunity } from '../types';
import * as api from '../api';

interface AttendanceManagerProps {
  opportunity: Opportunity;
  participants: User[];
  onAttendanceSubmitted: () => void;
}

const AttendanceManager: React.FC<AttendanceManagerProps> = ({
  opportunity,
  participants,
  onAttendanceSubmitted,
}) => {
  const [attendedUsers, setAttendedUsers] = useState<Set<number>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDurationPopup, setShowDurationPopup] = useState(false);
  // The duration fields start at the event's scheduled duration, which is the
  // expected runtime; the host only has to touch them if it actually ran long or short.
  const scheduledDuration = Number(opportunity.duration) || 0;
  const [durationHours, setDurationHours] = useState(Math.floor(scheduledDuration / 60));
  const [durationMinutes, setDurationMinutes] = useState(scheduledDuration % 60);
  const [isUpdating, setIsUpdating] = useState(false);

  // Sync attendedUsers from backend whenever attendance data changes, but don't
  // overwrite while the user is actively editing in update mode.
  useEffect(() => {
    if (isUpdating) return;
    if (opportunity.attendance_marked && opportunity.involved_users) {
      const attendedUserIds = new Set<number>();
      opportunity.involved_users.forEach((user) => {
        if (user.attended === true) {
          attendedUserIds.add(user.id);
        }
      });
      setAttendedUsers(attendedUserIds);
    }
  }, [opportunity.attendance_marked, opportunity.involved_users, isUpdating]);

  useEffect(() => {
    if (showDurationPopup) return;
    setDurationHours(Math.floor(scheduledDuration / 60));
    setDurationMinutes(scheduledDuration % 60);
  }, [scheduledDuration, showDurationPopup]);

  const handleAttendanceToggle = (userId: number) => {
    setAttendedUsers((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(userId)) {
        newSet.delete(userId);
      } else {
        newSet.add(userId);
      }
      return newSet;
    });
  };

  // Submits the current selection. An empty selection is valid: the event is
  // still recorded as having had its attendance marked, just with 0 attendees.
  const submitAttendance = async (totalMinutes: number) => {
    if (isSubmitting) return;

    const userIds = Array.from(attendedUsers);

    setIsSubmitting(true);
    try {
      await api.markAttendance({
        user_ids: userIds,
        opportunity_id: opportunity.id,
        duration: totalMinutes,
      });

      // Update the local opportunity object to reflect attendance submission
      opportunity.attendance_marked = true;

      setShowDurationPopup(false);
      setIsUpdating(false);
      onAttendanceSubmitted();
    } catch (error: any) {
      alert(`Error submitting attendance: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // opportunity.duration is stored in minutes; used as the fallback runtime when
  // nobody attended.
  const scheduledDurationLabel = (() => {
    const h = Math.floor(scheduledDuration / 60);
    const m = scheduledDuration % 60;
    if (h && m) return `${h}h ${m}m`;
    if (h) return `${h}h`;
    return `${m}m`;
  })();

  const handleSubmitClick = () => {
    if (isSubmitting || (opportunity.attendance_marked && !isUpdating)) return;

    // No one attended: there is no actual runtime to report, so skip the duration
    // prompt and fall back to the event's scheduled duration.
    if (attendedUsers.size === 0) {
      const confirmed = window.confirm(
        `No participants are marked as attended.\n\nSubmit with 0 attendees? The event will be recorded as having its attendance marked, using its scheduled duration of ${scheduledDurationLabel}.`
      );
      if (!confirmed) return;
      submitAttendance(scheduledDuration);
      return;
    }

    setShowDurationPopup(true);
  };

  const handleDurationSubmit = async () => {
    // Convert hours and minutes to total minutes
    await submitAttendance(durationHours * 60 + durationMinutes);
  };

  const handleDurationCancel = () => {
    setShowDurationPopup(false);
    setDurationHours(Math.floor(scheduledDuration / 60));
    setDurationMinutes(scheduledDuration % 60);
  };

  // Create opportunity date/time - dates are already converted to Eastern Time by the API
  const [year, month, day] = opportunity.date.split('-').map(Number);
  const [hours, minutes] = opportunity.time.split(':').map(Number);

  // Create the opportunity date/time string
  const opportunityDateString = (() => {
    return `${year}-${month.toString().padStart(2, '0')}-${day
      .toString()
      .padStart(2, '0')}T${hours
        .toString()
        .padStart(2, '0')}:${minutes
          .toString()
          .padStart(2, '0')}:00`;
  })();

  const opportunityDateTime = new Date(opportunityDateString);

  // Display time without additional timezone conversion (already Eastern Time from API)
  const displayTime = opportunityDateTime.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  // Display date without additional timezone conversion (already Eastern Time from API)
  const displayDate = opportunityDateTime.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const isAttendanceMarked = opportunity.attendance_marked;

  return (
    <div className="bg-white p-6 rounded-2xl shadow-lg">
      <h3 className="text-2xl font-bold mb-4">Attendance Management</h3>

      <div className="mb-4 p-4 bg-blue-50 rounded-lg">
        <p className="text-sm text-blue-800">
          <strong>Event Start Date:</strong> {displayDate}
        </p>
        <p className="text-sm text-blue-800">
          <strong>Event Start Time (Eastern):</strong> {displayTime}
        </p>
        <p className="text-sm text-blue-800 mt-1">✅ Attendance submission is always available</p>
        {isAttendanceMarked ? (
          <p className="text-sm text-green-800 mt-1 font-semibold">
            ✅ Attendance has been marked for this event ({attendedUsers.size}{' '}
            {attendedUsers.size === 1 ? 'attendee' : 'attendees'})
          </p>
        ) : (
          <p className="text-sm text-amber-800 mt-1 font-semibold">
            ⏳ Attendance has not been marked for this event yet
          </p>
        )}
      </div>

      <div className="mb-6">
        <h4 className="text-lg font-semibold mb-3">Participants ({participants.length})</h4>
        <div className="space-y-3 max-h-96 overflow-y-auto">
          {participants.map((participant) => (
            <div
              key={participant.id}
              className="flex items-center justify-between p-3 border rounded-lg hover:bg-gray-50"
            >
              <div className="flex items-center space-x-3">
                <img
                  src={api.getProfilePictureUrl(participant.profile_image, participant.photoURL)}
                  alt={participant.name}
                  className="w-10 h-10 flex-shrink-0 rounded-full object-cover"
                />
                <div>
                  <p className="font-medium text-gray-900">{participant.name}</p>
                  <p className="text-sm text-gray-500">{participant.email}</p>
                </div>
              </div>
              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attendedUsers.has(participant.id)}
                  onChange={() => handleAttendanceToggle(participant.id)}
                  disabled={isAttendanceMarked && !isUpdating}
                  className="w-4 h-4 text-cornell-red border-gray-300 rounded focus:ring-cornell-red disabled:opacity-50 disabled:cursor-not-allowed"
                />
                <span
                  className={`text-sm font-medium ${isAttendanceMarked && !isUpdating ? 'text-gray-400' : 'text-gray-700'}`}
                >
                  {isAttendanceMarked && !isUpdating
                    ? attendedUsers.has(participant.id)
                      ? 'Attended'
                      : 'Did not attend'
                    : 'Attended'}
                </span>
              </label>
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={handleSubmitClick}
          disabled={isSubmitting || (isAttendanceMarked && !isUpdating)}
          className={`flex-1 py-3 px-4 rounded-lg font-bold text-white transition-colors ${!isSubmitting && (!isAttendanceMarked || isUpdating)
              ? 'bg-cornell-red hover:bg-red-800'
              : 'bg-gray-400 cursor-not-allowed'
            }`}
        >
          {isSubmitting
            ? 'Submitting...'
            : isUpdating
              ? attendedUsers.size === 0
                ? 'Update Attendance (0 attendees)'
                : `Update Attendance (${attendedUsers.size} marked)`
              : isAttendanceMarked
                ? 'Attendance Already Submitted'
                : attendedUsers.size === 0
                  ? 'Mark Attendance (0 attendees)'
                  : `Submit Attendance (${attendedUsers.size} marked)`}
        </button>
        {isAttendanceMarked && !isUpdating && (
          <button
            onClick={() => setIsUpdating(true)}
            className="py-3 px-4 rounded-lg font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
          >
            Update
          </button>
        )}
        {isUpdating && (
          <button
            onClick={() => setIsUpdating(false)}
            className="py-3 px-4 rounded-lg font-bold text-white bg-gray-500 hover:bg-gray-600 transition-colors"
          >
            Cancel
          </button>
        )}
      </div>

      {/* Duration Popup */}
      {showDurationPopup && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white p-6 rounded-2xl shadow-lg max-w-md w-full mx-4">
            <h3 className="text-xl font-bold mb-4">Event Duration</h3>
            <p className="text-gray-600 mb-4">
              How long did the event run for? Prefilled with the scheduled duration of{' '}
              {scheduledDurationLabel} — adjust it if the event ran long or short.
            </p>

            <div className="space-y-4">
              <div className="flex items-center space-x-4">
                <div className="flex-1">
                  <label className="block text-sm font-medium text-gray-700 mb-2">Hours</label>
                  <input
                    type="text"
                    value={durationHours}
                    onChange={(e) => {
                      const value = e.target.value;
                      if (value === '') {
                        setDurationHours(0);
                      } else {
                        const numValue = parseInt(value);
                        if (!isNaN(numValue) && numValue >= 0 && numValue <= 24) {
                          setDurationHours(numValue);
                        }
                      }
                    }}
                    onBlur={(e) => {
                      const value = parseInt(e.target.value);
                      if (isNaN(value) || value < 0) {
                        setDurationHours(0);
                      } else if (value > 24) {
                        setDurationHours(24);
                      }
                    }}
                    placeholder="0-24"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                  />
                  <p className="text-xs text-gray-500 mt-1">Range: 0-24 hours</p>
                </div>
                <div className="flex-1">
                  <label className="block text-sm font-medium text-gray-700 mb-2">Minutes</label>
                  <input
                    type="text"
                    value={durationMinutes}
                    onChange={(e) => {
                      const value = e.target.value;
                      if (value === '') {
                        setDurationMinutes(0);
                      } else {
                        const numValue = parseInt(value);
                        if (!isNaN(numValue) && numValue >= 0 && numValue <= 59) {
                          setDurationMinutes(numValue);
                        }
                      }
                    }}
                    onBlur={(e) => {
                      const value = parseInt(e.target.value);
                      if (isNaN(value) || value < 0) {
                        setDurationMinutes(0);
                      } else if (value > 59) {
                        setDurationMinutes(59);
                      }
                    }}
                    placeholder="0-59"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                  />
                  <p className="text-xs text-gray-500 mt-1">Range: 0-59 minutes</p>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={handleDurationSubmit}
                  disabled={isSubmitting || (durationHours === 0 && durationMinutes === 0)}
                  className="flex-1 bg-cornell-red hover:bg-red-800 disabled:bg-gray-400 text-white font-bold py-2 px-4 rounded-lg transition-colors disabled:cursor-not-allowed"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit Attendance'}
                </button>
                <button
                  onClick={handleDurationCancel}
                  disabled={isSubmitting}
                  className="flex-1 bg-gray-500 hover:bg-gray-600 disabled:bg-gray-400 text-white font-bold py-2 px-4 rounded-lg transition-colors disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AttendanceManager;