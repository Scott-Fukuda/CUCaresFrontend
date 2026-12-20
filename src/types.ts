// Minimal user data returned by GET /api/users
export interface MinimalUser {
  id: number;
  name: string;
}

export interface User {
  id: number;
  name: string; // Single name property from backend
  email: string; // Must be @cornell.edu or @ithaca.edu
  password?: string; // In a real app, this would be a hash. Storing for simulation.
  profile_image?: string; // Profile image URL from backend
  photoURL?: string | null; // Google/Firebase profile image
  interests: string[];
  friendIds: number[];
  organizationIds: number[]; // Changed from groupIds to organizationIds
  admin?: boolean;
  registered?: boolean; // Whether user is registered for an opportunity
  attended?: boolean; // Whether user attended an opportunity
  gender?: string; // Gender (nullable)
  graduationYear?: string; // Graduation year
  academicLevel?: string; // Academic level
  major?: string; // Major/field of study
  birthday?: string; // Birthday (date)
  points: number; // Points earned from attended opportunities
  registration_date?: string; // Date and time when user registered
  phone?: string; // Phone number
  _lastUpdate?: number; // Internal timestamp for forcing re-renders
  car_seats: number; // Number of car seats available
  bio?: string; // bio
  carpool_waiver_signed?: boolean;
  subscribed: boolean;
  heard_about?: string;
}

export interface Opportunity {
  id: number;
  nonprofit?: string | null; // Changed from organization to nonprofit, now nullable
  name: string; // Changed from title to name
  description: string;
  date: string;
  time: string;
  duration: number; // Duration of the event in hours
  total_slots: number;
  imageUrl: string;
  points: number;
  isPrivate?: boolean;
  causes: string[];
  tags: string[];
  host_id?: number; // ID of the user who created this opportunity
  host_org_id?: number; // ID of the organization hosting this opportunity
  host_org_name?: string; // Name of the organization hosting this opportunity
  involved_users?: User[]; // Users involved in this opportunity from backend
  address: string; // Location/address of the opportunity (now required)
  approved?: boolean; // Whether the opportunity has been approved by admin
  comments: string[]; // Comments on the opportunity
  qualifications: string[]; // Qualifications for the opportunity
  attendance_marked?: boolean; // Whether the attendance has been marked by the host
  visibility: number[]; // empty list means public, otherwise list of organization IDs that can see it
  redirect_url?: string | null; // External URL for signup, null means normal signup
  multiopp_id?: number | null; // ID of the multi-opportunity group, null if not part of one
  multiopp?: MultiOpp | null;
  allow_carpool: boolean;
  carpool_id: string;
  /**
   * Contact details for an event posted through the public, no-account
   * nonprofit form. Absent for anything a signed-in student created -- there
   * the host user is the contact.
   */
  submitter?: OpportunitySubmitter | null;
}

export interface OpportunitySubmitter {
  org: string;
  name: string;
  email: string;
  phone: string;
}

type DaySlot = [string, number];

export interface MultiOpp {
  id: number;
  name: string;
  date: string; // represents the first date in the opps
  time: string
  days_of_week: Array<Record<string, DaySlot[]>>;
  week_frequency?: number | null;
  week_recurrences: number;
  created_at?: string;

  // Optional metadata (if you extend the serializer later)
  description?: string | null;
  causes?: string[];
  tags?: string[];
  address?: string;
  nonprofit?: string | null;
  image?: string | null;
  approved?: boolean;
  host_user_id?: number | null;
  host_org_name?: string | null;
  qualifications?: string[];
  visibility?: number[];
  redirect_url?: string | null;
  total_slots?: number | null;

  opportunities: Opportunity[];
}

export interface MiniOpp {
  id: number;
  date: string;
  duration: number;
  allow_carpool: boolean;
  carpool_id: string | null;
}

export interface SignUp {
  userId: number;
  opportunityId: number;
}

export type StudentGroupCategory =
  | 'Fraternity'
  | 'Sorority'
  | 'Professional Club'
  | 'Sports Team'
  | 'Performing Arts Group'
  | 'Project Team';
export const studentGroupCategories: StudentGroupCategory[] = [
  'Fraternity',
  'Sorority',
  'Professional Club',
  'Sports Team',
  'Performing Arts Group',
  'Project Team',
];

export type OrganizationType =
  | 'Fraternity'
  | 'Multicultural Fraternity'
  | 'Panhellenic Sorority'
  | 'Business Fraternity'
  | 'Professional Club'
  | 'Sports Team'
  | 'Performing Arts Group'
  | 'Project Team'
  | 'Cultural'
  | 'Community Service'
  | 'Religious'
  | 'Other';
export const organizationTypes: OrganizationType[] = [
  'Fraternity',
  'Multicultural Fraternity',
  'Panhellenic Sorority',
  'Business Fraternity',
  'Professional Club',
  'Sports Team',
  'Performing Arts Group',
  'Project Team',
  'Cultural',
  'Community Service',
  'Religious',
  'Other',
];

export interface StudentGroup {
  id: number;
  name: string;
  category: StudentGroupCategory;
}

export interface Organization {
  id: number;
  name: string;
  type: string;
  description?: string;
  approved?: boolean;
  host_user_id?: number;
  member_count?: number;
  users?: User[]; // Array of users who are members of this organization
  date_created?: string;
}

export interface Friendship {
  id: number;
  receiver_name: string;
  requester_name: string;
  accepted: boolean;
}

export type FriendshipStatus = 'friends' | 'sent' | 'received' | 'add';

export interface UserWithFriendshipStatus {
  user_id: number;
  name: string;
  profile_image: string | null;
  email: string;
  friendship_status: FriendshipStatus;
  friendship_id: number;
}

export interface FriendshipsResponse {
  current_user_id: number;
  users: UserWithFriendshipStatus[];
  total_users: number;
}

export interface BadgeThresholdData {
  points: number;
  signUpCount: number;
  signups: SignUp[];
  opportunities: Opportunity[];
  friendsCount: number;
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  icon: string; // emoji
  threshold: (data: BadgeThresholdData) => boolean;
}

export interface Notification {
  id: number;
  userId: number; // The user to notify
  type: 'friend_request' | 'mention' | 'badge_earned' | 'opportunity_reminder';
  content: string;
  link?: string; // e.g., to a post or profile
  isRead: boolean;
  createdAt: string; // ISO string
}

export const allInterests = [
  'Environment & Sustainability',
  'Homelessness Relief',
  'Food Security and Hunger Relief',
  'Health and Wellness',
  'Education',
  'Religious',
  'Other',
];

export const genderOptions = [
  'Male',
  'Female',
  'Prefer not to say'
];

export const academicLevelOptions = ['Undergraduate', 'Graduate', 'Faculty'];

export type MemberTeam = 'Leadership' | 'Student Advisory Board';
export type MemberSubteam = 'Development' | 'Marketing' | 'Outreach' | 'Technical';

export interface Member {
  id: number;
  name: string;
  picture: string;
  hometown: string;
  study: string;
  campusOrgs: string[];
  favoriteService: string;
  role: string;
  /**
   * Team as of the FA26 people database. Past members keep their entry but have
   * no team, and the About Us page only lists people who have one.
   */
  team?: MemberTeam;
  /** Subteam within Leadership. The advisory board has no subteams. */
  subteam?: MemberSubteam;
}

export interface Quote {
  text: string;
  /** Omitted for CampusCares' own lines, which are intentionally unattributed. */
  author?: string;
}

export interface Waiver {
  id: string;
  typed_name: string;
  type: string;
  content: string;
  checked_consent: boolean;
  user_id: number;
  organization_id?: number;
}

export interface Carpool {
  id: string;
  opportunity_id: string;
}

export interface Ride {
  id: string;
  carpool_id: string;
  driver_id: string;
  driver_name: string;
  driver_seats: number;
  riders: RideRider[]
}

export interface RideRider {
  id: string;
  ride_id: string;
  user_id: string;
  pickup_location: string;
  profile_image?: string;
  photoURL?: string;
  name: string;
  notes?: string
}

/** Site-wide banner message, controlled by admins. */
export interface Announcement {
  enabled: boolean;
  message: string;
  link: string;
}

/** What the donation page needs to render, from GET /donations/config. */
export interface DonationConfig {
  /** False until the backend has Stripe keys (and, for live keys, launch approval). */
  enabled: boolean;
  /** Stripe test mode: no real money moves. */
  test_mode: boolean;
  currency: string;
  preset_amounts_cents: number[];
  min_amount_cents: number;
  max_amount_cents: number;
  organization: string;
  /** Legally required wording; the donation page must display it. */
  tax_deductible_statement: string;
}

export type DonationStatus = 'pending' | 'succeeded' | 'failed' | 'expired' | 'refunded';

export interface Donation {
  id: number;
  user_id: number | null;
  donor_name: string | null;
  donor_email: string | null;
  amount_cents: number;
  amount: string;
  currency: string;
  status: DonationStatus;
  livemode: boolean;
  created_at: string | null;
  completed_at: string | null;
  receipt_sent: boolean;
}

export interface AdminDonationsPage {
  donations: Donation[];
  page: number;
  per_page: number;
  total: number;
  pages: number;
  total_raised_cents: number;
}

export interface FeedOrderItem {
  id: number;
  is_multiopp: boolean;
}

export interface FeedOrderResponse {
  id?: number;
  order: FeedOrderItem[];
  invisible_multiopps: number[];
}

export type FeedItem =
  | { kind: 'opp'; data: Opportunity }
  | { kind: 'multiopp'; data: MultiOpp };

export interface Car {
  id: string;
  user_id: string;
  color?: string;
  model?: string;
  seats: number;
  license_plate?: string;
}