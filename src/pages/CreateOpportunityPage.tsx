import React, { useState, useRef, useEffect } from 'react';
import { allInterests, Opportunity, Organization, MultiOpp } from '../types';
import { ORG_PRESETS, applyOrgPreset, orgIdsForPreset } from '../utils/orgPresets';
import { useNavigate, useLocation } from 'react-router-dom';
import * as api from '../api';
import { formatDateTimeForBackend } from '../utils/timeUtils';
import { useQueryClient } from '@tanstack/react-query';

// Helper function to transform opportunity from backend format to frontend format
const transformOpportunityFromBackend = (opp: any): Opportunity | MultiOpp => {
  // Detect if this is a recurring opportunity (MultiOpp)
  const isMultiOpp =
    opp.days_of_week !== undefined ||
    opp.week_frequency !== undefined ||
    opp.week_recurrences !== undefined;

  // ---------- COMMON: date/time parsing ----------
  let dateOnly = '';
  let timeOnly = '';

  if (opp.date) {
    const dateObj = new Date(opp.date);
    dateOnly = dateObj.toISOString().split('T')[0];

    if (opp.date.includes('GMT')) {
      // Backend sends GMT → convert to Eastern
      const gmtHours = dateObj.getUTCHours();
      const easternHours = (gmtHours - 4 + 24) % 24;
      const hours = easternHours.toString().padStart(2, '0');
      const minutes = dateObj.getUTCMinutes().toString().padStart(2, '0');
      const seconds = dateObj.getUTCSeconds().toString().padStart(2, '0');
      timeOnly = `${hours}:${minutes}:${seconds}`;
    } else {
      const hours = dateObj.getHours().toString().padStart(2, '0');
      const minutes = dateObj.getMinutes().toString().padStart(2, '0');
      const seconds = dateObj.getSeconds().toString().padStart(2, '0');
      timeOnly = `${hours}:${minutes}:${seconds}`;
    }
  }

  // Transform involved users if they exist
  const transformedInvolvedUsers = opp.involved_users ? opp.involved_users.map((involvedUser: any) => {
    const user = involvedUser.user || involvedUser;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      profile_image: user.profile_image,
      interests: user.interests || [],
      friendIds: user.friends || [],
      organizationIds: (user.organizations || []).map((org: any) => org.id) || [],
      admin: user.admin || false,
      gender: user.gender,
      graduationYear: user.graduation_year,
      academicLevel: user.academic_level,
      major: user.major,
      birthday: user.birthday,
      points: user.points || 0,
      registration_date: user.registration_date,
      phone: user.phone,
      car_seats: user.car_seats || 0,
      bio: user.bio,
      registered: involvedUser.registered || false,
      attended: involvedUser.attended || false,
      subscribed: involvedUser.subscribed,
      heard_about: involvedUser.heard_about || '',
    };
  }) : [];

  // ---------- COMMON: image URL ----------
  const resolvedImageUrl =
    opp.image_url || opp.image || opp.imageUrl || 'https://campus-cares.s3.us-east-2.amazonaws.com';

  // ---------- CASE 1: MultiOpp ----------
  if (isMultiOpp) {
    const firstOppDate = opp.opportunities && opp.opportunities.length > 0 ? opp.opportunities[0].date : null;
    const firstOppTime = firstOppDate ? new Date(firstOppDate) : null;
    return {
      id: opp.id,
      name: opp.name,
      date: firstOppDate ? firstOppDate.split('T')[0] : '',
      time: firstOppTime ? firstOppTime.toTimeString().split(' ')[0] : '',
      description: opp.description,
      causes: opp.causes ?? [],
      tags: opp.tags ?? [],
      address: opp.address ?? '',
      nonprofit: opp.nonprofit ?? '',
      image: resolvedImageUrl,
      approved: opp.approved ?? false,
      host_org_name: opp.host_org_name ?? null,
      qualifications: opp.qualifications ?? [],
      visibility: opp.visibility ?? [],
      host_org_id: opp.host_org_id ?? null,
      host_user_id: opp.host_user_id ?? null,
      days_of_week: opp.days_of_week ?? [],
      week_frequency: opp.week_frequency ?? 1,
      week_recurrences: opp.week_recurrences ?? 4,
      start_date: opp.start_date ?? null,
      opportunities: opp.opportunities ?? [],
      isMultiOpp: true,
    } as MultiOpp;
  }


  // ---------- CASE 2: Single Opportunity ----------
  return {
    id: opp.id,
    name: opp.name,
    nonprofit: opp.nonprofit || null,
    description: opp.description,
    date: dateOnly,
    time: timeOnly,
    duration: opp.duration,
    total_slots: opp.total_slots || 10,
    imageUrl: resolvedImageUrl,
    points: opp.duration || 0,
    causes: opp.causes !== undefined ? opp.causes : [],
    isPrivate: false,
    host_id: opp.host_user_id || opp.host_org_id,
    host_org_id: opp.host_org_id,
    host_org_name: opp.host_org_name,
    involved_users: transformedInvolvedUsers,
    address: opp.address || '',
    approved: opp.approved !== undefined ? opp.approved : true,
    attendance_marked: opp.attendance_marked !== undefined ? opp.attendance_marked : false,
    visibility: opp.visibility !== undefined ? opp.visibility : [],
    comments: opp.comments !== undefined ? opp.comments : [],
    qualifications: opp.qualifications !== undefined ? opp.qualifications : [],
    tags: opp.tags !== undefined ? opp.tags : [],
    redirect_url: opp.redirect_url !== undefined ? opp.redirect_url : null,
  } as Opportunity;
};


interface CreateOpportunityPageProps {
  /** Absent in publicMode: a nonprofit posting from the homepage has no account. */
  currentUser?: any;
  organizations: Organization[];
  opportunities?: Opportunity[];
  allOpps?: (Opportunity | MultiOpp)[];
  setAllOpps?: (allOpps: (Opportunity | MultiOpp)[] | ((prev: (Opportunity | MultiOpp)[]) => (Opportunity | MultiOpp)[])) => void;
  /**
   * Renders the no-account version used by /post-opportunity.
   *
   * Same form, with three differences: contact fields are collected and
   * required (there is no account to read them off), the submission goes to the
   * public API routes, and the host organization is not asked for -- the
   * backend files every public submission under CampusCares, unapproved, so a
   * picker here would be a control that does nothing.
   */
  publicMode?: boolean;
  // setOpportunities: (
  //   opportunities: Opportunity[] | ((prev: Opportunity[]) => Opportunity[])
  // ) => void;
}


const CreateOpportunityPage: React.FC<CreateOpportunityPageProps> = ({
  currentUser,
  organizations, // Add this parameter
  setAllOpps,
  allOpps,
  opportunities,
  publicMode = false,
  // setOpportunities,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  // A public submitter is never an admin, whatever currentUser happens to hold.
  const isAdmin = !publicMode && Boolean(currentUser?.admin);
  // Where "Cancel" and the back link go: a public visitor has no feed to
  // return to, so they go back to the marketing home page.
  const exitPath = publicMode ? '/' : '/opportunities';
  const exitLabel = publicMode ? 'Back to Home' : 'Back to Opportunities';

  const clonedOpportunityData = location.state?.clonedOpportunityData;

  // Update the initial formData state to use cloned data
  const [formData, setFormData] = useState({
    name: clonedOpportunityData?.name || '',
    description: clonedOpportunityData?.description || '',
    cause: clonedOpportunityData?.causes || ([] as string[]),
    tags: clonedOpportunityData?.tags || ([] as string[]),
    date: clonedOpportunityData?.date || '',
    time: clonedOpportunityData?.time || '',
    duration: clonedOpportunityData?.duration || 60,
    total_slots: clonedOpportunityData?.total_slots || 10,
    nonprofit: clonedOpportunityData?.nonprofit || '',
    host_org_id: clonedOpportunityData?.host_org_id || '',
    address: clonedOpportunityData?.address || '',
    redirect_url: clonedOpportunityData?.redirect_url || '',
    imageUrl: clonedOpportunityData?.imageUrl || '',

    // New fields for private events and visibility (list of org ids)
    isPrivate: clonedOpportunityData?.isPrivate || false,
    visibility: clonedOpportunityData?.visibility || [] as number[],
    allow_carpool: clonedOpportunityData?.allow_carpool || false,

    // publicMode only: who to contact about this submission. Ignored by the
    // authenticated route, which takes the host from the signed-in user.
    submitter_org: '',
    submitter_name: '',
    submitter_email: '',
    submitter_phone: '',
  });

  // set isPrivate and visibility if cloning a private event for form UI
  useEffect(() => {
    if (clonedOpportunityData?.visibility?.length > 0) {
      setFormData((prev) => ({
        ...prev,
        isPrivate: true,
        visibility: clonedOpportunityData.visibility,
      }));
    }
  }, [clonedOpportunityData]);

  // Add image preview state for cloned images
  const [imagePreview, setImagePreview] = useState<string | null>(
    clonedOpportunityData?.imageUrl || null
  );
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Repeating event controls
  const [isRecurring, setIsRecurring] = useState(false);
  const [daysOfWeek, setDaysOfWeek] = useState<
    { [key: string]: [string, number][] }[]
  >([]);
  const [weekFrequency, setWeekFrequency] = useState<number>(1);
  const [weekRecurrences, setWeekRecurrences] = useState<number>(4);
  const [startDate, setStartDate] = useState<string>('');


  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  // For searchable org selector when event is private
  const [orgFilter, setOrgFilter] = useState<string>('');

  // Filtered + alphabetically sorted organizations for the checklist
  const filteredOrgs = organizations
    .filter((org) => org.name.toLowerCase().includes(orgFilter.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  const toggleOrgSelection = (orgId: number) => {
    setFormData((prev) => {
      const current: number[] = Array.isArray(prev.visibility) ? prev.visibility : [];
      const exists = current.includes(orgId);
      const next = exists ? current.filter((id) => id !== orgId) : [...current, orgId];
      return { ...prev, visibility: next } as typeof prev;
    });
  };

  const applyPreset = (presetId: string) => {
    const preset = ORG_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setFormData((prev) => {
      const current: number[] = Array.isArray(prev.visibility) ? prev.visibility : [];
      return { ...prev, visibility: applyOrgPreset(current, preset, organizations) } as typeof prev;
    });
  };

  const clearOrgSelection = () => {
    setFormData((prev) => ({ ...prev, visibility: [] }) as typeof prev);
  };

  const isOrgSelected = (orgId: number) => {
    return Array.isArray(formData.visibility) && (formData.visibility as number[]).includes(orgId);
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleCausesChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedCauses = Array.from(e.target.selectedOptions, (option) => option.value);
    setFormData((prev) => ({
      ...prev,
      cause: selectedCauses,
    }));
  };

  const handleTagsChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedTags = Array.from(e.target.selectedOptions, (option) => option.value);
    setFormData((prev) => ({
      ...prev,
      tags: selectedTags,
    }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImageFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
      setImageFile(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {

      // Upload image first if selected
      let imageUrl = clonedOpportunityData?.imageUrl || ''; // ✅ default to cloned image if present

      // Upload image first if user selected a new one
      if (imageFile) {
        const imageFormData = new FormData();
        imageFormData.append('file', imageFile);

        try {
          const file = imageFormData.get('file') as File;
          const uploadResponse = await api.uploadProfilePicture(file);

          try {
            imageUrl = await api.uploadProfilePicture(file);
            // Replace cloned image with new uploaded one
          } catch (error) {
            console.error('Failed to upload image:', error);
          }
        } catch (uploadError: any) {
          console.error('Image upload error:', uploadError);
          setError(`Image upload failed: ${uploadError.message}`);
          setIsSubmitting(false);
          return;
        }
      }


      // Create FormData for multipart/form-data
      const formDataToSend = new FormData();

      // Add all the form fields
      formDataToSend.append('name', formData.name);
      formDataToSend.append('description', formData.description);
      // // Add causes as array
      // formData.cause.forEach((cause: string) => {
      //   formDataToSend.append('causes', cause);
      // });
      // Add tags as array
      formData.tags.forEach((tag: string) => {
        formDataToSend.append('tags', tag);
      });
      // A recurring public submission carries its times in days_of_week, and
      // the public route has no use for a top-level date; the authenticated
      // route still expects one either way.
      if (!publicMode || !isRecurring) {
        formDataToSend.append('date', formatDateTimeForBackend(formData.date, formData.time));
      }
      formDataToSend.append('duration', formData.duration.toString());
      formDataToSend.append('total_slots', formData.total_slots.toString());
      formDataToSend.append('nonprofit', formData.nonprofit);
      formDataToSend.append('address', formData.address);
      formDataToSend.append('allow_carpool', formData.allow_carpool)

      if (publicMode) {
        // The public routes decide the host org/user and force approved=false,
        // so the only thing to send is who to contact about the submission.
        formDataToSend.append('submitter_org', formData.submitter_org.trim());
        formDataToSend.append('submitter_name', formData.submitter_name.trim());
        formDataToSend.append('submitter_email', formData.submitter_email.trim());
        formDataToSend.append('submitter_phone', formData.submitter_phone.trim());
      } else {
        formDataToSend.append('host_org_id', formData.host_org_id);
        formDataToSend.append('host_user_id', currentUser.id.toString());
        formDataToSend.append('points', formData.duration.toString());
        formDataToSend.append('approved', isAdmin ? 'true' : 'false');
      }

      // Add redirect URL if provided
      if (formData.redirect_url.trim()) {
        formDataToSend.append('redirect_url', formData.redirect_url.trim());
      }

      // Add image URL if uploaded
      if (imageUrl) {
        formDataToSend.append('image', imageUrl);
      } else {
      }
      if (isRecurring) {
        formDataToSend.append('start_date', startDate);
        formDataToSend.append('days_of_week', JSON.stringify(daysOfWeek));
        formDataToSend.append('week_frequency', weekFrequency.toString());
        formDataToSend.append('week_recurrences', weekRecurrences.toString());
      }


      // If private, append visibility org ids as a single JSON field (numbers)
      // This ensures the backend receives a JSON array of integers instead of
      // multiple string entries (FormData always serializes values as strings).

      if (formData.isPrivate && Array.isArray(formData.visibility)) {
        try {
          formDataToSend.append('visibility', JSON.stringify(formData.visibility));
        } catch (e) {
          console.error('Failed to serialize visibility array', e);
        }
      }

      // Make the API call
      const newOpp = publicMode
        ? isRecurring
          ? await api.createPublicMultiOpportunity(formDataToSend)
          : await api.createPublicOpportunity(formDataToSend)
        : isRecurring
          ? await api.createMultiOpportunity(formDataToSend)
          : await api.createOpportunity(formDataToSend);
      // console.log('Created opportunity (raw):', newOpp);

      if (publicMode) {
        // Nothing to merge into local state: the submission is unapproved, so
        // it is not in any list this visitor can see. Just confirm and leave.
        setSuccess(true);
        setTimeout(() => {
          navigate('/');
        }, 5000);
        return;
      }

      // Transform the opportunity to match the frontend format
      const rawOpp = isRecurring ? newOpp.multiopp : newOpp;
      const transformedOpp = transformOpportunityFromBackend(rawOpp);
      // console.log('Transformed opportunity:', transformedOpp);

      const isSingleOpp = !isRecurring;

      if (isAdmin) {
        const approvedOpp = { ...transformedOpp, approved: true };

        if (isSingleOpp) {
          // setOpportunities((prev) => [approvedOpp as Opportunity, ...prev]);
        }

        setAllOpps?.((prev) => {
          const updated = [approvedOpp, ...prev];
          return updated;
        });
      } else if (isSingleOpp) {
        // setOpportunities((prev) => [transformedOpp as Opportunity, ...prev]);
        queryClient.invalidateQueries({ queryKey: ['opportunities'] });
      }

      setSuccess(true);
      setTimeout(() => {
        navigate('/opportunities');
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'An error occurred while creating the opportunity');
    } finally {
      setIsSubmitting(false);
    }
  };

  const addDaySlot = (day: string) => {
    const updated = [...daysOfWeek];
    const existing = updated.find((d) => Object.keys(d)[0] === day);
    if (existing) {
      existing[day].push(['', 60]); // default time + duration
    } else {
      updated.push({ [day]: [['', 60]] });
    }
    setDaysOfWeek(updated);
  };

  const updateDaySlot = (day: string, index: number, field: 'time' | 'duration', value: string) => {
    const updated = [...daysOfWeek];
    const target = updated.find((d) => Object.keys(d)[0] === day);
    if (target) {
      const slots = target[day];
      if (field === 'time') slots[index][0] = value;
      else slots[index][1] = parseInt(value);
      target[day] = slots;
    }
    setDaysOfWeek(updated);
  };

  const removeDaySlot = (day: string, index: number) => {
    const updated = [...daysOfWeek];
    const target = updated.find((d) => Object.keys(d)[0] === day);
    if (target) {
      target[day].splice(index, 1);
      if (target[day].length === 0) {
        const filtered = updated.filter((d) => Object.keys(d)[0] !== day);
        setDaysOfWeek(filtered);
        return;
      }
    }
    setDaysOfWeek(updated);
  };


  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="bg-white rounded-2xl shadow-lg p-8">
        <div className="flex items-center justify-between mb-2">
          <h1 className="text-3xl font-bold text-gray-800">
            {publicMode ? 'Post an Opportunity' : 'Create New Opportunity'}
          </h1>
          <button
            onClick={() => navigate(exitPath)}
            className="text-gray-600 hover:text-gray-800 transition-colors whitespace-nowrap"
          >
            ← {exitLabel}
          </button>
        </div>

        {publicMode ? (
          <p className="text-gray-600 mb-8">
            Tell us about the volunteer opportunity your organization needs help with. No account
            needed — our team reviews every submission before it goes out to students, and we will
            reach out using the contact details below.
          </p>
        ) : (
          <div className="mb-6" />
        )}

        {success && (
          <div className="mb-6 p-4 bg-green-100 border border-green-400 text-green-700 rounded-lg">
            {publicMode ? (
              <>
                <p className="font-semibold">Thank you — your opportunity has been submitted!</p>
                <p className="text-sm mt-1">
                  Our team will review it and get in touch at{' '}
                  {formData.submitter_email.trim() || 'the email you provided'}. Taking you back to
                  the home page...
                </p>
              </>
            ) : (
              'Opportunity created successfully! Redirecting...'
            )}
          </div>
        )}

        {error && (
          <div className="mb-6 p-4 bg-red-100 border border-red-400 text-red-700 rounded-lg">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {publicMode && (
            <div className="bg-gray-50 border rounded-lg p-4">
              <h2 className="text-lg font-semibold text-gray-800">Your Organization</h2>
              <p className="text-sm text-gray-600 mt-1 mb-4">
                So we know who to contact about this event. This is not shown to students.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Organization Name *
                  </label>
                  <input
                    type="text"
                    name="submitter_org"
                    value={formData.submitter_org}
                    onChange={handleInputChange}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                    placeholder="e.g. Ithaca Community Food Bank"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    name="submitter_name"
                    value={formData.submitter_name}
                    onChange={handleInputChange}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                    placeholder="Full name"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Your Email *
                  </label>
                  <input
                    type="email"
                    name="submitter_email"
                    value={formData.submitter_email}
                    onChange={handleInputChange}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                    placeholder="you@organization.org"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Phone Number (Optional)
                  </label>
                  <input
                    type="tel"
                    name="submitter_phone"
                    value={formData.submitter_phone}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                    placeholder="(607) 555-0100"
                  />
                </div>
              </div>
            </div>
          )}

          {publicMode && (
            <h2 className="text-lg font-semibold text-gray-800 pt-2">Event Details</h2>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Opportunity Name *
              </label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleInputChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                placeholder="Enter opportunity name"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Total Slots *</label>
              <input
                type="number"
                name="total_slots"
                value={formData.total_slots}
                onChange={handleInputChange}
                required
                min="1"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Nonprofit Name (Optional)
              </label>
              {publicMode && (
                <p className="text-xs text-gray-500 mb-2">
                  The name students will see on the event. Leave blank to use your organization
                  name above.
                </p>
              )}
              <input
                type="text"
                name="nonprofit"
                value={formData.nonprofit}
                onChange={handleInputChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                placeholder="Enter nonprofit name (optional)"
              />
            </div>

            {/*
              * Left out of publicMode: the backend hosts every public
              * submission under CampusCares, so asking a nonprofit to pick a
              * student organization here would be a field that changes nothing.
              */}
            {!publicMode && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Host Organization *
                </label>
                <select
                  name="host_org_id"
                  value={formData.host_org_id}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                >
                  <option value="">Select an organization</option>
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Address/Location
              </label>
              <input
                type="text"
                name="address"
                value={formData.address}
                onChange={handleInputChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                placeholder="Enter the location or address for this opportunity"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Redirect Link (Optional)
              </label>
              <input
                type="url"
                name="redirect_url"
                value={formData.redirect_url}
                onChange={handleInputChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                placeholder="https://example.com/register"
              />
              <p className="text-xs text-gray-500 mt-1">
                If you would like this opportunity to redirect to an external registration, enter
                the link here.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Description *</label>
            <textarea
              name="description"
              value={formData.description}
              onChange={handleInputChange}
              required
              rows={4}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
              placeholder="Describe the opportunity..."
            />
          </div>

          {/* <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Tags
              </label>
              <select
                name="tags"
                multiple
                value={formData.tags}
                onChange={handleTagsChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
              >
                <option value="Rides Provided">Rides Provided</option>
                <option value="Food Provided">Food Provided</option>
                <option value="Fundraiser">Fundraiser</option>
              </select>
              <p className="text-xs text-gray-500 mt-1">Hold Ctrl/Cmd to select multiple tags</p>
            </div> */}

          {/* <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Causes</label>
            <select
              name="cause"
              multiple
              value={formData.cause}
              onChange={handleCausesChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
            >
              {allInterests.map((cause) => (
                <option key={cause} value={cause}>
                  {cause}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">Hold Ctrl/Cmd to select multiple causes</p>
          </div> */}
          {(isAdmin || publicMode) && (
            <>
              <div className="pt-6 border-t mt-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Does this event repeat?
                </label>
                <div className="flex items-center space-x-3 mb-4">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    className="h-4 w-4 text-cornell-red"
                  />
                  <span className="text-gray-700">Yes</span>
                  <input
                    type="checkbox"
                    checked={!isRecurring}
                    onChange={(e) => setIsRecurring(!e.target.checked)}
                    className="h-4 w-4 text-cornell-red"
                  />
                  <span className="text-gray-700">No</span>
                </div>

                {isRecurring && (
                  <div className="bg-gray-50 p-4 rounded-lg border space-y-6">
                    {/* Days + Time Slots */}
                    <div>
                      <p className="font-semibold mb-3">Which days of the week does this occur on?</p>
                      <div className="space-y-4">
                        {days.map((day) => {
                          const existing = daysOfWeek.find((d) => Object.keys(d)[0] === day);
                          return (
                            <div key={day}>
                              <div className="flex items-center justify-between">
                                <span className="font-medium text-gray-800">{day}</span>
                                <button
                                  type="button"
                                  onClick={() => addDaySlot(day)}
                                  className="text-sm bg-blue-100 text-blue-600 px-2 py-1 rounded hover:bg-blue-200"
                                >
                                  + Add time
                                </button>
                              </div>

                              {existing &&
                                existing[day].map(([time, duration], idx) => (
                                  <div key={idx} className="flex gap-2 mt-2">
                                    <input
                                      type="time"
                                      value={time}
                                      onChange={(e) => updateDaySlot(day, idx, 'time', e.target.value)}
                                      className="border border-gray-300 rounded px-2 py-1 w-32"
                                    />
                                    <input
                                      type="number"
                                      value={duration}
                                      onChange={(e) => updateDaySlot(day, idx, 'duration', e.target.value)}
                                      min={15}
                                      step={15}
                                      className="border border-gray-300 rounded px-2 py-1 w-24"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => removeDaySlot(day, idx)}
                                      className="text-red-500 hover:text-red-700 text-sm"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                ))}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Frequency */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        How often does this repeat? (every X weeks)
                      </label>
                      <input
                        type="number"
                        value={weekFrequency}
                        onChange={(e) => setWeekFrequency(parseInt(e.target.value) || 1)}
                        min={1}
                        className="w-32 border border-gray-300 rounded px-2 py-1"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        When should this recurring event start?
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        required
                        className="border border-gray-300 rounded px-2 py-1 w-56"
                      />
                    </div>


                    {/* Recurrence count */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        For how many weeks should this pattern repeat?
                      </label>
                      <input
                        type="number"
                        value={weekRecurrences}
                        onChange={(e) => setWeekRecurrences(parseInt(e.target.value) || 1)}
                        min={1}
                        className="w-32 border border-gray-300 rounded px-2 py-1"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>)
          }

          {!isRecurring && (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Date *</label>
                <input
                  type="date"
                  name="date"
                  value={formData.date}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Time *</label>
                <input
                  type="time"
                  name="time"
                  value={formData.time}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Duration (minutes) *
                </label>
                <input
                  type="number"
                  name="duration"
                  value={formData.duration}
                  onChange={handleInputChange}
                  required
                  min="15"
                  step="15"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                />
              </div>
            </>
          )}


          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Is this event private? (Only visible to selected organizations)
            </label>
            <select
              name="isPrivate"
              value={formData.isPrivate ? 'yes' : 'no'}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, isPrivate: e.target.value === 'yes' }))
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>

            <p className="text-xs text-gray-500 mt-1">
              Private events are only visible to members of the host organization and any other
              selected organizations.
            </p>

            {formData.isPrivate && (
              <div className="mt-3">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-medium text-gray-700">
                    Select organizations allowed to see this event
                  </label>
                  <button
                    type="button"
                    onClick={clearOrgSelection}
                    disabled={!Array.isArray(formData.visibility) || formData.visibility.length === 0}
                    className="text-sm text-cornell-red font-semibold hover:underline disabled:text-gray-400 disabled:no-underline disabled:cursor-not-allowed"
                  >
                    Clear all
                  </button>
                </div>
                {/* Controlled at "" so picking the same preset twice still fires */}
                <select
                  value=""
                  onChange={(e) => applyPreset(e.target.value)}
                  className="w-full mb-2 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                >
                  <option value="" disabled>
                    Quick select by group type...
                  </option>
                  {ORG_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label} ({orgIdsForPreset(preset, organizations).length})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Filter organizations..."
                  value={orgFilter}
                  onChange={(e) => setOrgFilter(e.target.value)}
                  className="w-full mb-2 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
                />
                <div className="max-h-40 overflow-auto border rounded-lg p-2">
                  {filteredOrgs.map((org) => (
                    <label key={org.id} className="flex items-center space-x-2 py-1">
                      <input
                        type="checkbox"
                        checked={isOrgSelected(org.id)}
                        onChange={() => toggleOrgSelection(org.id)}
                        className="form-checkbox h-4 w-4 text-cornell-red"
                      />
                      <span className="text-sm text-gray-700">{org.name}</span>
                    </label>
                  ))}
                  {filteredOrgs.length === 0 && (
                    <p className="text-sm text-gray-500">No organizations match your search.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Enable carpooling for this event?
            </label>
            <select
              name="allowCarpool"
              value={formData.allow_carpool ? 'yes' : 'no'}
              onChange={(e) => setFormData(prev => ({ ...prev, allow_carpool: e.target.value === 'yes' }))}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red focus:border-transparent"
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>

            <p className="text-xs text-gray-500 mt-1">
              Volunteers can sign up to drive or request a ride through the system.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Opportunity Image
            </label>
            <div
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center cursor-pointer hover:border-cornell-red transition-colors"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              {imageFile ? (
                <div>
                  <p className="text-green-600 font-medium">✓ {imageFile.name} selected</p>
                  <p className="text-sm text-gray-500 mt-1">Click to change or drag a new image</p>
                </div>
              ) : imagePreview ? (
                <div>
                  <img
                    src={imagePreview}
                    alt="Cloned opportunity preview"
                    className="max-h-32 mx-auto mb-2 rounded-lg"
                  />
                  <p className="text-blue-600 font-medium">✓ Using cloned image</p>
                  <p className="text-sm text-gray-500 mt-1">Click to change or drag a new image</p>
                </div>
              ) : (
                <div>
                  <p className="text-gray-600">Click to select or drag an image here</p>
                  <p className="text-sm text-gray-500 mt-1">Supports: JPG, PNG, GIF</p>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end space-x-4 pt-6">
            <button
              type="button"
              onClick={() => navigate(exitPath)}
              className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || success}
              className="px-6 py-2 bg-cornell-red text-white rounded-lg hover:bg-red-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {publicMode
                ? isSubmitting
                  ? 'Submitting...'
                  : 'Submit Opportunity'
                : isSubmitting
                  ? 'Creating...'
                  : 'Create Opportunity'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateOpportunityPage;
