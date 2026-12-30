import React, { useState, useEffect, useRef, useMemo } from 'react';
import InviteLinkGenerator from '../components/InviteLinkGenerator';
import AnnouncementAdmin from '../components/AnnouncementAdmin';
import ConfirmDialog from '../components/ConfirmDialog';
import { Opportunity, Organization, User, MultiOpp, FeedOrderItem, FeedItem } from '../types';
import * as api from '../api';
import {
  DndContext,
  closestCenter,
  pointerWithin,
  getFirstCollision,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  DragOverlay,
  UniqueIdentifier,
  useDroppable,
  CollisionDetection,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

const DroppableZone: React.FC<{ id: string; children: React.ReactNode; className?: string }> = ({ id, children, className }) => {
  const { setNodeRef } = useDroppable({ id });
  return <div ref={setNodeRef} className={className}>{children}</div>;
};
import { auth } from '../firebase-config';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAllUsers } from '../hooks/useAllUsers';
import {
  UnapprovedReviewRow,
  groupUnapprovedForReview,
  reviewRowName,
} from '../utils/unapprovedReview';

interface AdminPageProps {
  currentUser: User;
  opportunities: Opportunity[];
  multiopps: MultiOpp[];
  // setOpportunities: React.Dispatch<React.SetStateAction<Opportunity[]>>;
  organizations: Organization[];
  setOrganizations: React.Dispatch<React.SetStateAction<Organization[]>>;
}

// ── Sortable mini-card used in the Feed Order section ──────────────────────
const SortableCard: React.FC<{ item: FeedItem }> = ({ item }) => {
  const id = `${item.kind === 'multiopp'}-${item.data.id}`;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const name = item.data.name;
  const nonprofit = item.kind === 'opp' ? item.data.nonprofit : item.data.nonprofit;
  const formatDate = (raw: string) => {
    // Handle both 'YYYY-MM-DD' and full ISO strings
    const d = raw.includes('T') ? new Date(raw) : new Date(raw + 'T00:00:00');
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const rawDate = item.kind === 'opp'
    ? item.data.date
    : (() => {
        const upcoming = item.data.opportunities
          ?.slice()
          .sort((a, b) => a.date.localeCompare(b.date))
          .find((o) => {
            const d = o.date.includes('T') ? new Date(o.date) : new Date(o.date + 'T00:00:00');
            return d >= today;
          });
        return upcoming?.date ?? null;
      })();

  const date = rawDate ? formatDate(rawDate) : 'No future occurrences';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-3 bg-white border border-gray-200 rounded-lg px-4 py-3 shadow-sm"
    >
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        className="text-gray-400 hover:text-gray-600 cursor-grab active:cursor-grabbing touch-none flex-shrink-0"
        aria-label="Drag to reorder"
      >
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
          <path d="M7 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm6 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM7 8a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm6 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm-6 6a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm6 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" />
        </svg>
      </button>

      {/* Type badge */}
      <span className={`flex-shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full ${
        item.kind === 'multiopp'
          ? 'bg-purple-100 text-purple-700'
          : 'bg-blue-100 text-blue-700'
      }`}>
        {item.kind === 'multiopp' ? 'RECURRING' : 'ONE-TIME'}
      </span>

      {/* Info */}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-gray-900 truncate">{name}</p>
        {nonprofit && (
          <p className="text-xs text-gray-500 truncate">{nonprofit}</p>
        )}
      </div>

      {/* Date */}
      <span className="flex-shrink-0 text-xs text-gray-400">{date}</span>
    </div>
  );
};

/**
 * The admin panel's sections, grouped by what someone is there to do.
 *
 * Everything used to sit in one long column, which buried the drag-and-drop
 * feed editor and the approval queues below several screens of one-off tools.
 * One tab is open at a time so each panel gets the whole width.
 */
const ADMIN_TABS = [
  { id: 'overview', label: 'Overview', description: 'Totals and shortcuts.' },
  { id: 'approvals', label: 'Approvals', description: 'Opportunities and organizations awaiting review.' },
  { id: 'attendance', label: 'Attendance', description: 'Past opportunities whose attendance has not been marked yet.' },
  { id: 'feed', label: 'Feed order', description: 'Drag to reorder the feed and hide series.' },
  { id: 'outreach', label: 'Outreach', description: 'Announcement banner and invite links.' },
  { id: 'data', label: 'Users & data', description: 'Emails, CSV exports and the security token.' },
] as const;

type AdminTabId = (typeof ADMIN_TABS)[number]['id'];

const AdminPage: React.FC<AdminPageProps> = ({
  currentUser,
  opportunities,
  multiopps,
  // setOpportunities,
  organizations,
  setOrganizations,
}) => {
  // The admin user table is the whole point of this page.
  const { allUsers: allUsers } = useAllUsers();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<AdminTabId>('overview');

  // ── Feed Order state ───────────────────────────────────────────────────────
  const [visibleItems, setVisibleItems] = useState<FeedItem[]>([]);
  const [invisibleItems, setInvisibleItems] = useState<FeedItem[]>([]); // multiopps only
  const [activeItem, setActiveItem] = useState<FeedItem | null>(null);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [orderSaveStatus, setOrderSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  const itemKey = (item: FeedItem) => `${item.kind === 'multiopp'}-${item.data.id}`;

  // visibleRef/invisibleRef mirror state for reads inside DnD handlers
  const visibleRef = useRef<FeedItem[]>([]);
  const invisibleRef = useRef<FeedItem[]>([]);
  useEffect(() => { visibleRef.current = visibleItems; }, [visibleItems]);
  useEffect(() => { invisibleRef.current = invisibleItems; }, [invisibleItems]);

  // Tracks which container the dragged item currently lives in — updated
  // synchronously in handleDragOver so handleDragEnd always sees the right value.
  const activeContainerRef = useRef<'visible' | 'invisible' | null>(null);

  // Prefer pointer-within detection (works for empty containers), fall back to closest center
  const collisionDetection: CollisionDetection = (args) => {
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) return pointerCollisions;
    return getFirstCollision(closestCenter(args)) ? closestCenter(args) : [];
  };

  const findContainerForId = (id: UniqueIdentifier): 'visible' | 'invisible' | null => {
    if (id === 'visible' || id === 'invisible') return id as 'visible' | 'invisible';
    if (visibleRef.current.some((i) => itemKey(i) === id)) return 'visible';
    if (invisibleRef.current.some((i) => itemKey(i) === id)) return 'invisible';
    return null;
  };

  useEffect(() => {
    const buildFeedItems = async () => {
      let savedOrder: FeedOrderItem[] = [];
      let savedInvisible: number[] = [];
      try {
        const resp = await api.getFeedOrder();
        savedOrder = resp.order;
        savedInvisible = resp.invisible_multiopps;
      } catch (_) {}

      const positionMap = new Map<string, number>(
        savedOrder.map((item, index) => [`${item.is_multiopp}-${item.id}`, index])
      );
      const invisibleSet = new Set(savedInvisible);

      const standaloneOpps: FeedItem[] = opportunities
        .filter((o) => o.approved && !o.multiopp)
        .map((o) => ({ kind: 'opp' as const, data: o }));

      const allMultiItems: FeedItem[] = multiopps
        .filter((m) => m.approved !== false)
        .map((m) => ({ kind: 'multiopp' as const, data: m }));

      const visible: FeedItem[] = [
        ...standaloneOpps,
        ...allMultiItems.filter((i) => !invisibleSet.has(i.data.id)),
      ].sort((a, b) => {
        const posA = positionMap.get(itemKey(a)) ?? Infinity;
        const posB = positionMap.get(itemKey(b)) ?? Infinity;
        return posA - posB;
      });

      const invisible: FeedItem[] = allMultiItems.filter((i) => invisibleSet.has(i.data.id));

      setVisibleItems(visible);
      setInvisibleItems(invisible);
    };

    buildFeedItems();
  }, [opportunities, multiopps]);

  const handleDragStart = (event: DragStartEvent) => {
    const id = event.active.id;
    const item =
      visibleRef.current.find((i) => itemKey(i) === id) ||
      invisibleRef.current.find((i) => itemKey(i) === id) ||
      null;
    setActiveItem(item);
    activeContainerRef.current = findContainerForId(id);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeContainer = activeContainerRef.current;
    const overContainer = findContainerForId(over.id);

    if (!activeContainer || !overContainer || activeContainer === overContainer) return;

    // Only multiopps can move to invisible
    const movingItem =
      visibleRef.current.find((i) => itemKey(i) === active.id) ||
      invisibleRef.current.find((i) => itemKey(i) === active.id);
    if (!movingItem || movingItem.kind !== 'multiopp') return;

    if (activeContainer === 'visible' && overContainer === 'invisible') {
      setVisibleItems((prev) => prev.filter((i) => itemKey(i) !== active.id));
      setInvisibleItems((prev) => [...prev, movingItem]);
    } else {
      setInvisibleItems((prev) => prev.filter((i) => itemKey(i) !== active.id));
      setVisibleItems((prev) => [...prev, movingItem]);
    }
    // Update synchronously so handleDragEnd sees the correct container
    activeContainerRef.current = overContainer;
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveItem(null);
    const container = activeContainerRef.current;
    activeContainerRef.current = null;

    if (!over || active.id === over.id || !container) return;

    // Cross-container moves are already done in handleDragOver.
    // Only handle same-container reordering here.
    const overContainer = findContainerForId(over.id);
    if (container !== overContainer) return;

    if (container === 'visible') {
      setVisibleItems((items) => {
        const ids = items.map(itemKey);
        const oldIndex = ids.indexOf(active.id as string);
        const newIndex = ids.indexOf(over.id as string);
        return oldIndex === -1 || newIndex === -1 ? items : arrayMove(items, oldIndex, newIndex);
      });
    } else {
      setInvisibleItems((items) => {
        const ids = items.map(itemKey);
        const oldIndex = ids.indexOf(active.id as string);
        const newIndex = ids.indexOf(over.id as string);
        return oldIndex === -1 || newIndex === -1 ? items : arrayMove(items, oldIndex, newIndex);
      });
    }
    setOrderSaveStatus('idle');
  };

  const handleSaveFeedOrder = async () => {
    setIsSavingOrder(true);
    setOrderSaveStatus('idle');
    try {
      const order: FeedOrderItem[] = visibleItems.map((item) => ({
        id: item.data.id,
        is_multiopp: item.kind === 'multiopp',
      }));
      const invisibleIds = invisibleItems.map((i) => i.data.id);
      await Promise.all([
        api.updateFeedOrder(order),
        api.updateInvisibleMultiopps(invisibleIds),
      ]);
      queryClient.invalidateQueries({ queryKey: ['feedOrder'] });
      setOrderSaveStatus('saved');
      setTimeout(() => setOrderSaveStatus('idle'), 2500);
    } catch {
      setOrderSaveStatus('error');
    } finally {
      setIsSavingOrder(false);
    }
  };
  // ── End Feed Order ─────────────────────────────────────────────────────────

  // Helper function to get user name by ID
  const getUserNameById = (userId?: number): string => {
    if (!userId) return 'Unknown';
    const user = allUsers.find((u) => u.id === userId);
    return user ? user.name : 'Unknown';
  };
  const [selectedOpportunities, setSelectedOpportunities] = useState<Set<number>>(new Set());
  const [selectedOrganizations, setSelectedOrganizations] = useState<Set<number>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [unapprovedOpportunities, setUnapprovedOpportunities] = useState<Opportunity[]>([]);
  const [approvedOpportunitiesCount, setApprovedOpportunitiesCount] = useState<number>(0);
  const [unapprovedOrganizations, setUnapprovedOrganizations] = useState<Organization[]>([]);
  // Access requests from people who proved an address but are not on the
  // approved list -- nonprofit staff, partners, alumni.
  const [accessRequests, setAccessRequests] = useState<api.AccessRequest[]>([]);
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isLoadingToken, setIsLoadingToken] = useState(false);
  const [securityToken, setSecurityToken] = useState<string | null>(null);
  const [showCopied, setShowCopied] = useState(false);
  const [userEmails, setUserEmails] = useState<string[]>([]);
  const [isLoadingEmails, setIsLoadingEmails] = useState(false);
  const [showEmails, setShowEmails] = useState(false);
  const [approvedEmail, setApprovedEmail] = useState<string>('');
  const [isAddingEmail, setIsAddingEmail] = useState(false);

  // ── Admin access state ─────────────────────────────────────────────────────
  // Seeded from the allUsers prop so the list renders at once, then refreshed
  // from the server when the tab opens, since allUsers is loaded at app start
  // and another admin may have changed things since.
  const [adminRoster, setAdminRoster] = useState<User[]>(allUsers);
  const [isRefreshingRoster, setIsRefreshingRoster] = useState(false);
  const [adminSearch, setAdminSearch] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  const [isSavingAdmin, setIsSavingAdmin] = useState(false);
  // The pending grant/revoke awaiting confirmation. Changing who can approve
  // events and mark attendance is worth one deliberate extra click.
  const [pendingAdminChange, setPendingAdminChange] = useState<{ user: User; makeAdmin: boolean } | null>(null);
  const [csvData, setCsvData] = useState<any[]>([]);
  const [isLoadingCsv, setIsLoadingCsv] = useState(false);
  const [showCsv, setShowCsv] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  // CSV data management
  // ── Unmarked attendance state ──────────────────────────────────────────────
  const [allTimeOpportunities, setAllTimeOpportunities] = useState<Opportunity[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(true);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [selectedUnmarkedOpps, setSelectedUnmarkedOpps] = useState<Set<number>>(new Set());
  const [isMarkingAttendance, setIsMarkingAttendance] = useState(false);

  const [userCsv, setUserCsv] = useState<string | null>(null);
  const [oppCsv, setOppCsv] = useState<string | null>(null);
  const [activeCsv, setActiveCsv] = useState<'users' | 'opps' | null>(null);

  // Fetch unapproved opportunities and organizations
  useEffect(() => {
    const fetchUnapprovedData = async () => {
      try {
        setLoading(true);
        setError(null);

        const [opportunities, organizations, approvedCount, requests] = await Promise.all([
          api.getUnapprovedOpportunities(),
          api.getUnapprovedOrgs(),
          api.getApprovedOpportunitiesCount(),
          api.getAccessRequests('pending'),
        ]);

        setUnapprovedOpportunities(opportunities);
        setUnapprovedOrganizations(organizations);
        setApprovedOpportunitiesCount(approvedCount);
        setAccessRequests(requests);
      } catch (err: any) {
        console.error('Error fetching unapproved data:', err);
        setError(err.message || 'Failed to fetch unapproved data');
      } finally {
        setLoading(false);
      }
    };

    fetchUnapprovedData();
  }, []);

  // The `opportunities` prop comes from /opps/current, so past events are not in
  // it. Fetch the all-time list to find past events with unmarked attendance.
  useEffect(() => {
    const fetchAllOpportunities = async () => {
      try {
        setAttendanceLoading(true);
        setAttendanceError(null);
        const all = await api.getOpportunities();
        setAllTimeOpportunities(all);
      } catch (err: any) {
        console.error('Error fetching all opportunities:', err);
        setAttendanceError(err.message || 'Failed to fetch opportunities');
      } finally {
        setAttendanceLoading(false);
      }
    };

    fetchAllOpportunities();
  }, []);

  const registeredCount = (opp: Opportunity) =>
    opp.involved_users?.filter((u) => u.registered === true).length ?? 0;

  // Past opportunities that still show attendance_marked === false, most recent
  // first. Unapproved events and events nobody registered for are left out:
  // there is no attendance for a host to mark on either.
  const unmarkedPastOpportunities = React.useMemo(() => {
    const now = new Date();
    return allTimeOpportunities
      .filter((opp) => {
        if (opp.attendance_marked) return false;
        if (opp.approved === false) return false;
        if (registeredCount(opp) === 0) return false;
        const oppDateTime = new Date(`${opp.date}T${opp.time || '00:00:00'}`);
        if (isNaN(oppDateTime.getTime())) return false;
        return oppDateTime < now;
      })
      .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
  }, [allTimeOpportunities]);

  const toggleUnmarkedOpp = (oppId: number) => {
    setSelectedUnmarkedOpps((prev) => {
      const next = new Set(prev);
      if (next.has(oppId)) {
        next.delete(oppId);
      } else {
        next.add(oppId);
      }
      return next;
    });
  };

  const allUnmarkedSelected =
    unmarkedPastOpportunities.length > 0 &&
    unmarkedPastOpportunities.every((opp) => selectedUnmarkedOpps.has(opp.id));

  const toggleAllUnmarkedOpps = () => {
    setSelectedUnmarkedOpps(
      allUnmarkedSelected ? new Set() : new Set(unmarkedPastOpportunities.map((o) => o.id))
    );
  };

  // Marks every registered user as attended on each selected opportunity, using
  // the event's scheduled duration as the runtime.
  const handleMarkAllRegistrantsAttended = async () => {
    const selected = unmarkedPastOpportunities.filter((opp) =>
      selectedUnmarkedOpps.has(opp.id)
    );
    if (selected.length === 0) return;

    const totalRegistrants = selected.reduce((sum, opp) => sum + registeredCount(opp), 0);
    const confirmed = window.confirm(
      `Mark all registered users as attended on ${selected.length} ` +
        `${selected.length === 1 ? 'opportunity' : 'opportunities'}?\n\n` +
        `${totalRegistrants} ${totalRegistrants === 1 ? 'registration' : 'registrations'} ` +
        `will be marked attended and awarded points for each event's scheduled duration.`
    );
    if (!confirmed) return;

    setIsMarkingAttendance(true);
    const succeeded: number[] = [];
    const failed: string[] = [];

    for (const opp of selected) {
      try {
        await api.markAttendance({
          user_ids:
            opp.involved_users?.filter((u) => u.registered === true).map((u) => u.id) ?? [],
          opportunity_id: opp.id,
          duration: Number(opp.duration) || 0,
        });
        succeeded.push(opp.id);
      } catch (err: any) {
        console.error(`Failed to mark attendance for opportunity ${opp.id}:`, err);
        failed.push(`${opp.name}: ${err.message || 'unknown error'}`);
      }
    }

    // Drop the ones that went through from the list, and keep the rest selected
    // so a retry does not need the boxes ticked again.
    const succeededSet = new Set(succeeded);
    if (succeeded.length > 0) {
      setAllTimeOpportunities((prev) =>
        prev.map((opp) =>
          succeededSet.has(opp.id) ? { ...opp, attendance_marked: true } : opp
        )
      );
      queryClient.invalidateQueries({ queryKey: ['opportunities'] });
      queryClient.invalidateQueries({ queryKey: ['opportunity'] });
    }
    setSelectedUnmarkedOpps((prev) => new Set([...prev].filter((id) => !succeededSet.has(id))));
    setIsMarkingAttendance(false);

    if (failed.length > 0) {
      alert(
        `Marked attendance on ${succeeded.length} of ${selected.length}.\n\nFailed:\n` +
          failed.join('\n')
      );
    } else {
      alert(
        `Marked attendance on ${succeeded.length} ` +
          `${succeeded.length === 1 ? 'opportunity' : 'opportunities'}.`
      );
    }
  };

  // One review row per event, not per occurrence. See groupUnapprovedForReview.
  const unapprovedReviewRows = useMemo(
    () => groupUnapprovedForReview(unapprovedOpportunities),
    [unapprovedOpportunities]
  );

  /** Ticks or unticks every occurrence a review row stands for. */
  const handleReviewRowToggle = (row: UnapprovedReviewRow) => {
    const ids = row.occurrences.map((o) => o.id);
    const allSelected = ids.every((id) => selectedOpportunities.has(id));
    const newSelected = new Set(selectedOpportunities);

    // Partly-ticked selects the rest, rather than clearing what is there.
    ids.forEach((id) => (allSelected ? newSelected.delete(id) : newSelected.add(id)));
    setSelectedOpportunities(newSelected);
  };

  /** Deletes every occurrence a review row stands for, as one action. */
  const handleDeleteReviewRow = async (row: UnapprovedReviewRow) => {
    const isSeries = row.occurrences.length > 1;
    const label = reviewRowName(row);
    const confirmed = window.confirm(
      isSeries
        ? `Are you sure you want to delete "${label}" and all ${row.occurrences.length} of its dates? This action cannot be undone.`
        : `Are you sure you want to delete the opportunity "${label}"? This action cannot be undone.`
    );
    if (!confirmed) return;

    const ids = new Set(row.occurrences.map((o) => o.id));
    const originalUnapprovedOpportunities = [...unapprovedOpportunities];

    try {
      setUnapprovedOpportunities((prev) => prev.filter((opp) => !ids.has(opp.id)));
      // A tick left behind would approve an occurrence that no longer exists.
      setSelectedOpportunities((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });

      await Promise.all(Array.from(ids).map((id) => api.deleteOpportunity(id)));
    } catch (error: any) {
      setUnapprovedOpportunities(originalUnapprovedOpportunities);
      alert(`Error deleting opportunity: ${error.message}`);
    }
  };

  const handleOpportunityToggle = (oppId: number) => {
    const newSelected = new Set(selectedOpportunities);
    if (newSelected.has(oppId)) {
      newSelected.delete(oppId);
    } else {
      newSelected.add(oppId);
    }
    setSelectedOpportunities(newSelected);
  };

  const handleOrganizationToggle = (orgId: number) => {
    const newSelected = new Set(selectedOrganizations);
    if (newSelected.has(orgId)) {
      newSelected.delete(orgId);
    } else {
      newSelected.add(orgId);
    }
    setSelectedOrganizations(newSelected);
  };

  const handleDeleteOrganization = async (orgId: number, orgName: string) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete the organization "${orgName}"? This action cannot be undone.`
    );
    if (!confirmed) return;

    // Store original state for potential rollback
    const originalUnapprovedOrganizations = [...unapprovedOrganizations];

    try {
      // Immediately remove from frontend (optimistic update)
      setUnapprovedOrganizations((prev) => prev.filter((org) => org.id !== orgId));

      // Make API call to backend
      await api.deleteOrganization(orgId);
    } catch (error: any) {
      // Revert frontend state if backend delete failed
      setUnapprovedOrganizations(originalUnapprovedOrganizations);
      alert(`Error deleting organization: ${error.message}`);
    }
  };

  const handleSubmit = async () => {
    if (selectedOpportunities.size === 0 && selectedOrganizations.size === 0) {
      alert('Please select at least one item to approve.');
      return;
    }

    setIsSubmitting(true);

    // Store original state for potential rollback
    const originalOpportunities = [...opportunities];
    const originalOrganizations = [...organizations];
    const originalUnapprovedOpportunities = [...unapprovedOpportunities];
    const originalUnapprovedOrganizations = [...unapprovedOrganizations];
    const originalApprovedOpportunitiesCount = approvedOpportunitiesCount;

    try {
      // Immediately update frontend state (optimistic update)

      // Get the selected opportunities and organizations
      const selectedOpps = unapprovedOpportunities.filter((opp) =>
        selectedOpportunities.has(opp.id)
      );
      const selectedOrgs = unapprovedOrganizations.filter((org) =>
        selectedOrganizations.has(org.id)
      );

      // Add approved opportunities to the main opportunities list
      const approvedOpps = selectedOpps.map((opp) => ({ ...opp, approved: true }));
      // setOpportunities((prev) => [...prev, ...approvedOpps]);
      queryClient.invalidateQueries({ queryKey: ['opportunities'] });

      // Add approved organizations to the main organizations list
      const approvedOrgs = selectedOrgs.map((org) => ({ ...org, approved: true }));
      setOrganizations((prev) => [...prev, ...approvedOrgs]);

      // Remove from unapproved lists
      setUnapprovedOpportunities((prev) =>
        prev.filter((opp) => !selectedOpportunities.has(opp.id))
      );
      setUnapprovedOrganizations((prev) =>
        prev.filter((org) => !selectedOrganizations.has(org.id))
      );
      setApprovedOpportunitiesCount((prev) => prev + selectedOpportunities.size);

      // Clear selections
      setSelectedOpportunities(new Set());
      setSelectedOrganizations(new Set());

      // Make API calls to backend
      const opportunityPromises = Array.from(selectedOpportunities).map((oppId) =>
        api.updateOpportunity(oppId, { approved: true })
      );

      const organizationPromises = Array.from(selectedOrganizations).map((orgId) =>
        api.updateOrganization(orgId, { approved: true })
      );

      await Promise.all([...opportunityPromises, ...organizationPromises]);

      alert('Selected items have been approved successfully!');
    } catch (error: any) {
      // Revert frontend state if backend update failed
      // setOpportunities(originalOpportunities);
      queryClient.invalidateQueries({ queryKey: ['opportunities'] });
      setOrganizations(originalOrganizations);
      setUnapprovedOpportunities(originalUnapprovedOpportunities);
      setUnapprovedOrganizations(originalUnapprovedOrganizations);
      setApprovedOpportunitiesCount(originalApprovedOpportunitiesCount);

      alert(`Error approving items: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGetSecurityToken = async () => {
    try {
      setIsLoadingToken(true);
      setSecurityToken(null);

      // Get the current Firebase user from auth
      const firebaseUser = auth.currentUser;

      if (firebaseUser) {
        const token = await firebaseUser.getIdToken();
        setSecurityToken(token);
        return token;
      } else {
        setError('No authenticated Firebase user found. Please sign in again.');
      }
    } catch (error: any) {
      console.error('Error getting security token:', error);
      setError(`Failed to get security token: ${error.message}`);
    } finally {
      setIsLoadingToken(false);
    }
  };

  const handleGetUserEmails = async () => {
    try {
      setIsLoadingEmails(true);
      setError(null);

      const emails = await api.getSubscribedUserEmails();
      setUserEmails(emails);
      setShowEmails(true);
    } catch (error: any) {
      console.error('Error fetching user emails:', error);
      setError(`Failed to fetch user emails: ${error.message}`);
    } finally {
      setIsLoadingEmails(false);
    }
  };

  // Keep the roster in step with the prop when the app reloads users.
  useEffect(() => {
    setAdminRoster(allUsers);
  }, [allUsers]);

  // Refresh from the server whenever the tab is opened, so one admin sees
  // another's changes without a full page reload.
  useEffect(() => {
    if (activeTab !== 'data') return;
    let cancelled = false;
    (async () => {
      setIsRefreshingRoster(true);
      try {
        const fresh = await api.getUsersMinimal();
        if (!cancelled) setAdminRoster(fresh);
      } catch (err) {
        // A failed refresh is not worth an error banner: the seeded list is
        // still usable, and any stale write is rejected by the backend.
        console.warn('Could not refresh the admin roster:', err);
      } finally {
        if (!cancelled) setIsRefreshingRoster(false);
      }
    })();
    return () => { cancelled = true; };
  }, [activeTab]);

  const admins = adminRoster
    .filter((u) => u.admin)
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  // Only non-admins are searchable — the list above is where you go to remove one.
  const adminSearchResults = (() => {
    const q = adminSearch.trim().toLowerCase();
    if (!q) return [];
    return adminRoster
      .filter((u) => !u.admin)
      .filter((u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
      )
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .slice(0, 8);
  })();

  const applyAdminChange = async () => {
    // Guards a double-click on the confirm button, which would otherwise fire
    // the request twice while the first is still in flight.
    if (!pendingAdminChange || isSavingAdmin) return;
    const { user, makeAdmin } = pendingAdminChange;

    setIsSavingAdmin(true);
    setAdminError(null);
    setAdminNotice(null);
    try {
      await api.setUserAdmin(user.id, makeAdmin);
      setAdminRoster((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, admin: makeAdmin } : u))
      );
      setAdminNotice(
        makeAdmin
          ? `${user.name} is now an admin.`
          : `${user.name} is no longer an admin.`
      );
      setAdminSearch('');
      setPendingAdminChange(null);
    } catch (err: any) {
      setAdminError(err?.message || 'Could not update admin access. Please try again.');
      setPendingAdminChange(null);
    } finally {
      setIsSavingAdmin(false);
    }
  };

  const handleAddApprovedEmail = async () => {
    if (!approvedEmail.trim()) {
      setError('Please enter an email address');
      return;
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(approvedEmail.trim())) {
      setError('Please enter a valid email address');
      return;
    }

    try {
      setIsAddingEmail(true);
      setError(null);

      await api.addApprovedEmail(approvedEmail.trim());
      setApprovedEmail(''); // Clear the input
      alert(`Email "${approvedEmail.trim()}" has been added to the approved list successfully!`);
    } catch (error: any) {
      console.error('Error adding approved email:', error);
      setError(`Failed to add approved email: ${error.message}`);
    } finally {
      setIsAddingEmail(false);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleDownloadUsersCsv = async () => {
    try {
      const csvText = await api.getUserCsv();
      const blob = new Blob([csvText], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'users.csv';
      link.click();
    } catch (err) {
      console.error('Error downloading user CSV:', err);
      alert('Failed to download user CSV.');
    }
  };

  const handleDownloadOppsCsv = async () => {
    try {
      const csvText = await api.getOpportunityCsv();
      const blob = new Blob([csvText], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'opportunities.csv';
      link.click();
    } catch (err) {
      console.error('Error downloading opportunity CSV:', err);
      alert('Failed to download opportunity CSV.');
    }
  };
  const handleDownloadServiceDataCsv = async (startDate: string, endDate: string) => {
  try {
    const response = await api.getServiceDataCsv(startDate, endDate);
 
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `service_data_${startDate}_to_${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error("Error downloading CSV:", err);
    alert("Failed to download service data. Please try again.");
  }
};

const promptAndDownloadCsv = async () => {
  const today = new Date();
  const twoMonthsAgo = new Date();
  twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);

  const defaultStart = twoMonthsAgo.toISOString().split("T")[0];
  const defaultEnd = today.toISOString().split("T")[0];

  const startDate = window.prompt("Enter start date (YYYY-MM-DD):", defaultStart);
  if (!startDate) return;

  const endDate = window.prompt("Enter end date (YYYY-MM-DD):", defaultEnd);
  if (!endDate) return;

  await handleDownloadServiceDataCsv(startDate, endDate);
};


  /** Approve or deny an access request, removing it from the pending list. */
  const handleReviewAccessRequest = async (
    id: number,
    status: 'approved' | 'denied'
  ) => {
    const original = [...accessRequests];
    setReviewingId(id);

    // Optimistic, matching how the other approvals here behave; restored below
    // if the call fails so the row does not silently vanish.
    setAccessRequests((prev) => prev.filter((r) => r.id !== id));

    try {
      await api.reviewAccessRequest(id, status);
    } catch (err: any) {
      console.error('Error reviewing access request:', err);
      setError(err.message || 'Failed to update the request');
      setAccessRequests(original);
    } finally {
      setReviewingId(null);
    }
  };

  // Counts what the review tables show -- a recurring series is one pending
  // event, not one per date, so the badge matches the list it points at.
  const pendingCount =
    unapprovedReviewRows.length + unapprovedOrganizations.length + accessRequests.length;
  const activeTabMeta = ADMIN_TABS.find((tab) => tab.id === activeTab);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-gray-900 mb-2">Admin Panel</h1>
        <p className="text-gray-600">{activeTabMeta?.description}</p>
      </div>


      {/* Tabs: each panel is a full working area, so only one is open at a time */}
      <div className="mb-8 border-b border-gray-200">
        <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Admin sections">
          {ADMIN_TABS.map((tab) => {
            const isActive = tab.id === activeTab;
            const badge =
              tab.id === 'approvals'
                ? pendingCount
                : tab.id === 'attendance'
                  ? unmarkedPastOpportunities.length
                  : 0;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex-shrink-0 flex items-center gap-2 px-4 py-3 border-b-2 font-semibold text-sm transition-colors ${
                  isActive
                    ? 'border-cornell-red text-cornell-red'
                    : 'border-transparent text-gray-500 hover:text-gray-800 hover:border-gray-300'
                }`}
              >
                {tab.label}
                {badge > 0 && (
                  <span className="bg-cornell-red text-white text-xs font-bold px-2 py-0.5 rounded-full">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {activeTab === 'overview' && (
        <>
      {/* Statistics Section */}
      <div className="mb-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-lg shadow-lg border">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
                <svg
                  className="w-5 h-5 text-blue-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5-9a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z"
                  />
                </svg>
              </div>
            </div>
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-500">Total Users</p>
              <p className="text-2xl font-semibold text-gray-900">{allUsers.length}</p>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow-lg border">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
                <svg
                  className="w-5 h-5 text-green-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </div>
            </div>
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-500">Approved Opportunities</p>
              <p className="text-2xl font-semibold text-gray-900">
                {approvedOpportunitiesCount}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow-lg border">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
                <svg
                  className="w-5 h-5 text-purple-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
                  />
                </svg>
              </div>
            </div>
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-500">Approved Organizations</p>
              <p className="text-2xl font-semibold text-gray-900">
                {organizations.filter((org) => org.approved !== false).length}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow-lg border">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <div className="w-8 h-8 bg-amber-100 rounded-lg flex items-center justify-center">
                <svg
                  className="w-5 h-5 text-amber-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                  />
                </svg>
              </div>
            </div>
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-500">Attendance Not Marked</p>
              <p className="text-2xl font-semibold text-gray-900">
                {attendanceLoading ? '\u2014' : unmarkedPastOpportunities.length}
              </p>
              {!attendanceLoading && unmarkedPastOpportunities.length > 0 && (
                <button
                  onClick={() => setActiveTab('attendance')}
                  className="text-xs font-semibold text-cornell-red hover:text-red-800"
                >
                  Review past events →
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Quick Links */}
      <div className="mb-8 p-6 bg-gray-50 rounded-lg border">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">Quick Links</h2>
        <button
          onClick={() => navigate('/all-opportunities')}
          className="bg-cornell-red text-white px-5 py-2 rounded-lg hover:bg-red-800 transition-colors font-medium"
        >
          View All Opportunities
        </button>
      </div>
        </>
      )}

      {activeTab === 'approvals' && (
        <>
      {/* Loading State */}
      {loading && (
        <div className="text-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-cornell-red mx-auto mb-4"></div>
          <p className="text-gray-600">Loading unapproved items...</p>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="mb-6 p-4 bg-red-100 border border-red-400 text-red-700 rounded-lg">
          <p className="font-semibold">Error:</p>
          <p>{error}</p>
        </div>
      )}

      {/* Content - only show when not loading */}
      {!loading && (
        <>
          {/* Submit Button */}
          {(selectedOpportunities.size > 0 || selectedOrganizations.size > 0) && (
            <div className="mb-6">
              <button
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 transition-colors font-semibold disabled:opacity-50"
              >
                {isSubmitting
                  ? 'Approving...'
                  : `Approve Selected (${selectedOpportunities.size + selectedOrganizations.size})`}
              </button>
            </div>
          )}

          {/* Access Requests */}
          <div className="mb-12">
            <h2 className="text-2xl font-semibold text-gray-900 mb-1">
              Access Requests ({accessRequests.length})
            </h2>
            <p className="text-sm text-gray-600 mb-4">
              People who signed in with an email link but are not on the approved list. They have
              already proven they control the address; approving adds it to the approved emails.
            </p>

            {accessRequests.length === 0 ? (
              <div className="text-center py-8 text-gray-500 bg-white rounded-lg border">
                <p>No pending access requests.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {accessRequests.map((req) => (
                  <div key={req.id} className="bg-white rounded-lg border p-5">
                    <div className="flex flex-wrap justify-between items-start gap-4">
                      <div className="min-w-0">
                        <div className="font-semibold text-gray-900">{req.name}</div>
                        <a
                          href={`mailto:${req.email}`}
                          className="text-sm text-cornell-red hover:underline break-all"
                        >
                          {req.email}
                        </a>
                        {req.created_at && (
                          <div className="text-xs text-gray-500 mt-1">
                            Requested {new Date(req.created_at).toLocaleDateString()}
                          </div>
                        )}
                      </div>

                      <div className="flex gap-2 shrink-0">
                        <button
                          onClick={() => handleReviewAccessRequest(req.id, 'approved')}
                          disabled={reviewingId === req.id}
                          className="px-4 py-2 bg-cornell-red text-white rounded-lg text-sm font-medium hover:bg-red-800 transition-colors disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleReviewAccessRequest(req.id, 'denied')}
                          disabled={reviewingId === req.id}
                          className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors disabled:opacity-50"
                        >
                          Deny
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 text-sm">
                      <p className="font-medium text-gray-700">Who they are</p>
                      <p className="text-gray-800 whitespace-pre-wrap break-words">{req.about}</p>
                    </div>

                    {req.connection && (
                      <div className="mt-3 text-sm">
                        <p className="font-medium text-gray-700">Connection to CampusCares</p>
                        <p className="text-gray-800 whitespace-pre-wrap break-words">
                          {req.connection}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Unapproved Opportunities */}
          <div className="mb-12">
            <h2 className="text-2xl font-semibold text-gray-900 mb-4">
              Unapproved Opportunities ({unapprovedReviewRows.length})
            </h2>

            {unapprovedReviewRows.length === 0 ? (
              <div className="text-center py-8 text-gray-500 bg-white rounded-lg border">
                <p>No unapproved opportunities.</p>
              </div>
            ) : (
              <div className="bg-white rounded-lg border overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Select
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Name
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Organization
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Creator
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Date
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {unapprovedReviewRows.map((row) => {
                        const opp = row.representative;
                        const isSeries = row.occurrences.length > 1;
                        const selectedCount = row.occurrences.filter((o) =>
                          selectedOpportunities.has(o.id)
                        ).length;
                        const allSelected = selectedCount === row.occurrences.length;

                        return (
                        <tr key={row.key} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <input
                              type="checkbox"
                              checked={allSelected}
                              /*
                               * Half-ticked when only some dates of a series
                               * are selected, which is reachable by approving
                               * part of a series before this grouping existed.
                               */
                              ref={(el) => {
                                if (el) el.indeterminate = selectedCount > 0 && !allSelected;
                              }}
                              onChange={() => handleReviewRowToggle(row)}
                              aria-label={`Select ${reviewRowName(row)}`}
                              className="h-4 w-4 text-cornell-red focus:ring-cornell-red border-gray-300 rounded"
                            />
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div>
                              <div className="text-sm font-medium text-gray-900">
                                {reviewRowName(row)}
                                {isSeries && (
                                  <span className="ml-2 inline-block rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 align-middle">
                                    Recurring · {row.occurrences.length} dates
                                  </span>
                                )}
                              </div>
                              <div className="break-words whitespace-pre-wrap">
                                {opp.description ? opp.description : 'No description specified'}
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {opp.nonprofit}
                          </td>
                          <td className="px-6 py-4 text-sm text-gray-900">
                            {/*
                              * A public nonprofit submission is hosted by the
                              * CampusCares account, so the creator name alone
                              * would hide where it came from. Show the
                              * nonprofit's own contact details instead.
                              */}
                            {opp.submitter ? (
                              <div>
                                <div className="font-medium">{opp.submitter.org}</div>
                                <div className="text-xs text-gray-600">
                                  {opp.submitter.name}
                                </div>
                                {opp.submitter.email && (
                                  <a
                                    href={`mailto:${opp.submitter.email}`}
                                    className="text-xs text-cornell-red hover:underline break-all"
                                  >
                                    {opp.submitter.email}
                                  </a>
                                )}
                                {opp.submitter.phone && (
                                  <div className="text-xs text-gray-600">
                                    {opp.submitter.phone}
                                  </div>
                                )}
                                <div className="text-xs text-gray-500 mt-1 italic">
                                  Submitted via public form
                                </div>
                              </div>
                            ) : (
                              getUserNameById(opp.host_id)
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {isSeries ? (
                              <div>
                                <div>
                                  {formatDate(row.occurrences[0].date)} –{' '}
                                  {formatDate(row.occurrences[row.occurrences.length - 1].date)}
                                </div>
                                <div className="text-xs text-gray-500">
                                  {row.occurrences.length} occurrences
                                </div>
                              </div>
                            ) : (
                              formatDate(opp.date)
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <button
                              onClick={() => handleDeleteReviewRow(row)}
                              className="text-red-600 hover:text-red-900 font-medium"
                            >
                              × Delete{isSeries ? ' series' : ''}
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Unapproved Organizations */}
          <div className="mb-12">
            <h2 className="text-2xl font-semibold text-gray-900 mb-4">
              Unapproved Organizations ({unapprovedOrganizations.length})
            </h2>

            {unapprovedOrganizations.length === 0 ? (
              <div className="text-center py-8 text-gray-500 bg-white rounded-lg border">
                <p>No unapproved organizations.</p>
              </div>
            ) : (
              <div className="bg-white rounded-lg border overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Select
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Name
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Type
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Creator
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Description
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {unapprovedOrganizations.map((org) => (
                        <tr key={org.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <input
                              type="checkbox"
                              checked={selectedOrganizations.has(org.id)}
                              onChange={() => handleOrganizationToggle(org.id)}
                              className="h-4 w-4 text-cornell-red focus:ring-cornell-red border-gray-300 rounded"
                            />
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm font-medium text-gray-900">{org.name}</div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {org.type}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {getUserNameById(org.host_user_id)}
                          </td>
                          <td className="px-6 py-4 text-sm text-gray-900">
                            <div className="max-w-xs truncate">
                              {org.description || 'No description provided'}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <button
                              onClick={() => handleDeleteOrganization(org.id, org.name)}
                              className="text-red-600 hover:text-red-900 font-medium"
                            >
                              × Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </>
      )}
        </>
      )}

      {activeTab === 'attendance' && (
        <>
          {attendanceLoading && (
            <div className="text-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-cornell-red mx-auto mb-4"></div>
              <p className="text-gray-600">Loading opportunities...</p>
            </div>
          )}

          {attendanceError && (
            <div className="mb-6 p-4 bg-red-100 border border-red-400 text-red-700 rounded-lg">
              <p className="font-semibold">Error:</p>
              <p>{attendanceError}</p>
            </div>
          )}

          {!attendanceLoading && (
            <div className="mb-12">
              <h2 className="text-2xl font-semibold text-gray-900 mb-2">
                Attendance Not Marked ({unmarkedPastOpportunities.length})
              </h2>
              <p className="text-gray-600 mb-4">
                Approved past opportunities with at least one registered sign-up whose
                host has not submitted attendance yet. An event with no attendees still
                counts as marked once the host submits it, so anything listed here has
                had no submission at all.
              </p>

              {unmarkedPastOpportunities.length > 0 && selectedUnmarkedOpps.size > 0 && (
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <button
                    onClick={handleMarkAllRegistrantsAttended}
                    disabled={isMarkingAttendance}
                    className="bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 transition-colors font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isMarkingAttendance
                      ? 'Marking attendance...'
                      : `Mark All Registrants Attended (${selectedUnmarkedOpps.size})`}
                  </button>
                  <button
                    onClick={() => setSelectedUnmarkedOpps(new Set())}
                    disabled={isMarkingAttendance}
                    className="text-gray-600 hover:text-gray-900 font-medium disabled:opacity-50"
                  >
                    Clear selection
                  </button>
                </div>
              )}

              {unmarkedPastOpportunities.length === 0 ? (
                <div className="text-center py-8 text-gray-500 bg-white rounded-lg border">
                  <p>Every past opportunity has had its attendance marked.</p>
                </div>
              ) : (
                <div className="bg-white rounded-lg border overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            <input
                              type="checkbox"
                              checked={allUnmarkedSelected}
                              onChange={toggleAllUnmarkedOpps}
                              aria-label="Select all opportunities"
                              className="h-4 w-4 text-cornell-red focus:ring-cornell-red border-gray-300 rounded"
                            />
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Name
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Organization
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Host
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Date
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Signed Up
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {unmarkedPastOpportunities.map((opp) => (
                          <tr
                            key={opp.id}
                            onClick={() => navigate(`/opportunity/${opp.id}`)}
                            className={`cursor-pointer ${
                              selectedUnmarkedOpps.has(opp.id) ? 'bg-red-50' : 'hover:bg-gray-50'
                            }`}
                          >
                            <td
                              className="px-6 py-4 whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={selectedUnmarkedOpps.has(opp.id)}
                                onChange={() => toggleUnmarkedOpp(opp.id)}
                                aria-label={`Select ${opp.name}`}
                                className="h-4 w-4 text-cornell-red focus:ring-cornell-red border-gray-300 rounded"
                              />
                            </td>
                            <td className="px-6 py-4">
                              <div className="text-sm font-medium text-gray-900">{opp.name}</div>
                              <span className="inline-block mt-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                Attendance not marked
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {opp.host_org_name || opp.nonprofit || '\u2014'}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {getUserNameById(opp.host_id)}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {formatDate(`${opp.date}T${opp.time || '00:00:00'}`)}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {registeredCount(opp)}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`/opportunity/${opp.id}`);
                                }}
                                className="text-cornell-red hover:text-red-800 font-medium"
                              >
                                Mark attendance
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {activeTab === 'feed' && (
        <>
      {/* Feed Order Section */}
      <div className="mb-8 p-6 bg-gray-50 rounded-lg border">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xl font-semibold text-gray-900">Feed Order</h2>
          <div className="flex items-center gap-3">
            {orderSaveStatus === 'saved' && (
              <span className="text-sm text-green-600 font-medium">Saved!</span>
            )}
            {orderSaveStatus === 'error' && (
              <span className="text-sm text-red-600 font-medium">Save failed</span>
            )}
            <button
              onClick={handleSaveFeedOrder}
              disabled={isSavingOrder}
              className="bg-cornell-red text-white px-4 py-2 rounded-lg hover:bg-red-800 transition-colors font-medium disabled:opacity-50"
            >
              {isSavingOrder ? 'Saving…' : 'Save Order'}
            </button>
          </div>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Drag cards to reorder. Move series cards into the Hidden section to hide them from the feed.
        </p>

        {visibleItems.length === 0 && invisibleItems.length === 0 ? (
          <p className="text-sm text-gray-400 italic">No approved opportunities yet.</p>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
          >
            {/* Visible feed */}
            <div className="mb-6">
              <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-2">Visible</h3>
              <SortableContext items={visibleItems.map(itemKey)} strategy={verticalListSortingStrategy}>
                <DroppableZone id="visible" className="flex flex-col gap-2 min-h-[48px]">
                  {visibleItems.map((item) => (
                    <SortableCard key={itemKey(item)} item={item} />
                  ))}
                </DroppableZone>
              </SortableContext>
            </div>

            {/* Hidden (invisible multiopps only) */}
            <div>
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">
                Hidden from Feed (Recurring Only)
              </h3>
              <SortableContext items={invisibleItems.map(itemKey)} strategy={verticalListSortingStrategy}>
                <DroppableZone id="invisible" className="flex flex-col gap-2 min-h-[64px] border-2 border-dashed border-gray-300 rounded-lg p-2">
                  {invisibleItems.length === 0 ? (
                    <p className="text-xs text-gray-400 italic text-center py-4">Drag series cards here to hide them</p>
                  ) : (
                    invisibleItems.map((item) => (
                      <SortableCard key={itemKey(item)} item={item} />
                    ))
                  )}
                </DroppableZone>
              </SortableContext>
            </div>

            <DragOverlay>
              {activeItem ? <SortableCard item={activeItem} /> : null}
            </DragOverlay>
          </DndContext>
        )}
      </div>
        </>
      )}

      {activeTab === 'outreach' && (
        <>
      <AnnouncementAdmin />

      <InviteLinkGenerator organizations={organizations} opportunities={opportunities} />
        </>
      )}

      {activeTab === 'data' && (
        <>
      {/* Admin Access Section */}
      <div className="mb-8 p-6 bg-gray-50 rounded-lg border">
        <div className="flex items-baseline justify-between gap-4 mb-1">
          <h2 className="text-xl font-semibold text-gray-900">Admin access</h2>
          {isRefreshingRoster && (
            <span className="text-xs text-gray-400">Refreshing…</span>
          )}
        </div>
        <p className="text-sm text-gray-600 mb-4">
          Admins can approve opportunities and organizations, mark attendance, export
          data and manage this panel. Only give it to people who need it.
        </p>

        {adminError && (
          <div className="mb-4 p-3 bg-red-100 border border-red-300 text-red-700 rounded-lg text-sm">
            {adminError}
          </div>
        )}
        {adminNotice && (
          <div className="mb-4 p-3 bg-green-100 border border-green-300 text-green-800 rounded-lg text-sm">
            {adminNotice}
          </div>
        )}

        {/* Current admins */}
        <h3 className="text-sm font-semibold text-gray-700 mb-2">
          Current admins ({admins.length})
        </h3>
        <ul className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-100 mb-6">
          {admins.length === 0 && (
            <li className="px-4 py-3 text-sm text-gray-500">No admins found.</li>
          )}
          {admins.map((user) => {
            const isSelf = user.id === currentUser.id;
            return (
              <li key={user.id} className="flex items-center gap-3 px-4 py-3">
                <img
                  src={api.getProfilePictureUrl(user.profile_image, user.photoURL)}
                  alt=""
                  className="w-8 h-8 rounded-full object-cover flex-shrink-0 bg-gray-100"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900 truncate">
                    {user.name}
                    {isSelf && (
                      <span className="ml-2 text-xs font-medium text-gray-500">(you)</span>
                    )}
                  </p>
                  <p className="text-xs text-gray-500 truncate">{user.email}</p>
                </div>
                {isSelf ? (
                  // Self-revoke is refused by the backend too — an admin removing
                  // their own access could lock the panel with nobody left in it.
                  <span className="text-xs text-gray-400 flex-shrink-0">
                    Ask another admin to remove you
                  </span>
                ) : (
                  <button
                    onClick={() => {
                      setAdminError(null);
                      setAdminNotice(null);
                      setPendingAdminChange({ user, makeAdmin: false });
                    }}
                    disabled={isSavingAdmin}
                    className="flex-shrink-0 text-sm bg-white border border-red-300 text-red-700 px-3 py-1 rounded hover:bg-red-50 transition-colors disabled:opacity-50"
                  >
                    Remove admin
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        {/* Promote someone */}
        <h3 className="text-sm font-semibold text-gray-700 mb-2">Make someone an admin</h3>
        <input
          type="text"
          value={adminSearch}
          onChange={(e) => setAdminSearch(e.target.value)}
          placeholder="Search users by name or email"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-cornell-red focus:border-transparent"
          disabled={isSavingAdmin}
        />

        {adminSearch.trim() && (
          <ul className="mt-3 bg-white border border-gray-200 rounded-lg divide-y divide-gray-100">
            {adminSearchResults.length === 0 && (
              <li className="px-4 py-3 text-sm text-gray-500">
                No matching users who aren't already admins.
              </li>
            )}
            {adminSearchResults.map((user) => (
              <li key={user.id} className="flex items-center gap-3 px-4 py-3">
                <img
                  src={api.getProfilePictureUrl(user.profile_image, user.photoURL)}
                  alt=""
                  className="w-8 h-8 rounded-full object-cover flex-shrink-0 bg-gray-100"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900 truncate">{user.name}</p>
                  <p className="text-xs text-gray-500 truncate">{user.email}</p>
                </div>
                <button
                  onClick={() => {
                    setAdminError(null);
                    setAdminNotice(null);
                    setPendingAdminChange({ user, makeAdmin: true });
                  }}
                  disabled={isSavingAdmin}
                  className="flex-shrink-0 text-sm bg-cornell-red text-white px-3 py-1 rounded hover:bg-red-800 transition-colors disabled:opacity-50"
                >
                  Make admin
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        isOpen={pendingAdminChange !== null}
        title={pendingAdminChange?.makeAdmin ? 'Make this user an admin?' : 'Remove admin access?'}
        message={
          pendingAdminChange
            ? pendingAdminChange.makeAdmin
              ? `${pendingAdminChange.user.name} (${pendingAdminChange.user.email}) will be able to approve opportunities and organizations, mark attendance, export user data and manage other admins.`
              : `${pendingAdminChange.user.name} (${pendingAdminChange.user.email}) will lose access to the admin panel. They keep their account and their points.`
            : ''
        }
        confirmLabel={isSavingAdmin ? 'Saving…' : pendingAdminChange?.makeAdmin ? 'Make admin' : 'Remove admin'}
        onConfirm={applyAdminChange}
        onCancel={() => setPendingAdminChange(null)}
      />

      {/* Security Token Section */}
<div className="mb-8 p-6 bg-gray-50 rounded-lg border">
  <h2 className="text-xl font-semibold text-gray-900 mb-4">Security Token</h2>

  <div className="flex flex-col space-y-4">
    <button
      onClick={async () => {
        setIsLoadingToken(true);
        try {
          const token = await handleGetSecurityToken();
          if (token) {
            await navigator.clipboard.writeText(token);
            setShowCopied(true);
            setTimeout(() => setShowCopied(false), 2000);
          }
        } finally {
          setIsLoadingToken(false);
        }
      }}
      disabled={isLoadingToken}
      className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors font-medium disabled:opacity-50 w-fit"
    >
      {isLoadingToken ? 'Getting Token...' : 'Get Security Token'}
    </button>

    {showCopied && (
      <div className="bg-green-100 text-green-800 px-3 py-2 rounded-md text-sm font-medium w-fit">
        ✅ Copied!
      </div>
    )}
  </div>
</div>


      {/* CSV Export Section */}
      <div className="mb-8 p-6 bg-gray-50 rounded-lg border">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">CSV Data Export</h2>
        <p className="text-sm text-gray-600 mb-4">
          Download complete user or opportunity data in CSV format.
        </p>

        <div className="flex flex-wrap gap-4">
          <button
            onClick={handleDownloadUsersCsv}
            className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors font-medium"
          >
            Download User CSV
          </button>

          <button
            onClick={handleDownloadOppsCsv}
            className="bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-700 transition-colors font-medium"
          >
            Download Opportunity CSV
          </button>

          <button
            onClick={promptAndDownloadCsv}
            className="bg-orange-600 text-white px-4 py-2 rounded-lg hover:bg-orange-700 transition-colors font-medium"
          >
            Download Service Data CSV
          </button>
        </div>
      </div>

      {/* User Emails Section */}
      <div className="mb-8 p-6 bg-gray-50 rounded-lg border">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">User Emails</h2>
        <div className="flex flex-col space-y-4">
          <button
            onClick={handleGetUserEmails}
            disabled={isLoadingEmails}
            className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors font-medium disabled:opacity-50 w-fit"
          >
            {isLoadingEmails ? 'Loading Emails...' : 'Get All User Emails'}
          </button>

          {showEmails && userEmails.length > 0 && (
            <div className="mt-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                User Emails ({userEmails.length} total):
              </label>
              <div className="bg-white border border-gray-300 rounded-lg p-3">
                <textarea
                  value={userEmails.join('\n')}
                  readOnly
                  className="w-full h-48 p-2 text-sm font-mono bg-gray-50 border border-gray-200 rounded resize-none"
                  placeholder="Emails will appear here..."
                />
                <div className="mt-2 flex space-x-2">
                  <button
                    onClick={() => navigator.clipboard.writeText(userEmails.join('\n'))}
                    className="text-sm bg-gray-600 text-white px-3 py-1 rounded hover:bg-gray-700 transition-colors"
                  >
                    Copy All Emails
                  </button>
                  <button
                    onClick={() => navigator.clipboard.writeText(userEmails.join(', '))}
                    className="text-sm bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700 transition-colors"
                  >
                    Copy as Comma-Separated
                  </button>
                  <button
                    onClick={() => setShowEmails(false)}
                    className="text-sm bg-red-600 text-white px-3 py-1 rounded hover:bg-red-700 transition-colors"
                  >
                    Hide Emails
                  </button>
                </div>
              </div>
            </div>
          )}

          {showEmails && userEmails.length === 0 && (
            <div className="mt-4 p-3 bg-yellow-100 border border-yellow-400 text-yellow-700 rounded-lg">
              <p>No user emails found.</p>
            </div>
          )}
        </div>
      </div>

      {/* Add Approved Email Section */}
      <div className="mb-8 p-6 bg-gray-50 rounded-lg border">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">Add Approved Email</h2>
        <p className="text-sm text-gray-600 mb-4">
          Add email addresses to the approved list for non-Cornell users.
        </p>
        <div className="flex flex-col space-y-4">
          <div className="flex gap-4">
            <input
              type="email"
              value={approvedEmail}
              onChange={(e) => setApprovedEmail(e.target.value)}
              placeholder="Enter email address (e.g., user@example.com)"
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-cornell-red focus:border-transparent"
              disabled={isAddingEmail}
              onKeyPress={(e) => {
                if (e.key === 'Enter') {
                  handleAddApprovedEmail();
                }
              }}
            />
            <button
              onClick={handleAddApprovedEmail}
              disabled={isAddingEmail || !approvedEmail.trim()}
              className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isAddingEmail ? 'Adding...' : 'Add Email'}
            </button>
          </div>
        </div>
      </div>
        </>
      )}

    </div>
  );
};

export default AdminPage;
