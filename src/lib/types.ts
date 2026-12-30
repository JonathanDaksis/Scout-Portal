export type Lang = 'en' | 'ar'

export interface Profile {
  id: string
  full_name: string
  email: string | null
  is_admin: boolean
  active: boolean
  language: Lang
  pending?: boolean
  /** Default group: Meetings, Scouts and Leaderboard open on it. */
  section_id?: string | null
  /** Short nickname set by the admin. */
  nickname?: string | null
}

export interface Section {
  id: string
  code: string
  name_en: string
  name_ar: string
  sort: number
}

export interface Patrol {
  id: string
  section_id: string
  name: string
}

export interface Child {
  id: string
  full_name: string
  section_id: string
  patrol_id: string | null
  phone: string | null
  active: boolean
  // Personal info (all optional)
  full_name_ar?: string | null     // original Arabic name
  gender?: Gender | null
  birthdate?: string | null        // YYYY-MM-DD
  email?: string | null
  grade?: string | null            // as written, e.g. "8th", "First College Year"
  grade_level?: number | null      // 0 = KG, 1–12 = school grade, 13+ = college year (for sorting/filtering)
  school?: string | null
  education_level?: string | null
  education_type?: string | null   // International / National
  school_weekend?: string | null
  address?: string | null
  confession_father?: string | null
}

export type Gender = 'male' | 'female'

/** Personal-info fields an admin can edit on a child (besides name/section/patrol/phone). */
export const CHILD_INFO_FIELDS = [
  'full_name_ar', 'gender', 'birthdate', 'email', 'grade', 'school', 'education_level', 'education_type',
  'school_weekend', 'address', 'confession_father',
] as const
export type ChildInfoField = (typeof CHILD_INFO_FIELDS)[number]

export interface Season {
  id: string
  name: string
  started_at: string
  ended_at: string | null
  is_current: boolean
  /** Points one evaluation is out of (EVAL_MAX_DEFAULT until the admin sets it). */
  eval_max?: number
}

/** Each semester has 3 evaluations; a scout's best 2 scores count towards their total. */
export const EVAL_ROUNDS = 3
export const EVAL_COUNTED = 2
export const EVAL_MAX_DEFAULT = 20

export interface Evaluation {
  id: string
  season_id: string
  child_id: string
  round: number          // 1–3
  score: number
  created_by: string
  updated_at: string
}

export interface Parameter {
  id: string
  code: string | null
  name_en: string
  name_ar: string
  points: number
  active: boolean
  sort: number
}

export interface RatingCategory {
  id: string
  name_en: string
  name_ar: string
  points_per_star: number
  active: boolean
  sort: number
}

export interface Meeting {
  id: string
  section_id: string
  season_id: string
  date: string
  title: string | null
  created_by: string
  created_at: string
}

export interface MeetingParameter {
  id: string
  meeting_id: string
  name: string
  points: number
  created_by: string
  created_at: string
}

export type EntryKind = 'parameter' | 'meeting_parameter' | 'manual' | 'rating'

export interface ScoreEntry {
  id: string
  child_id: string
  season_id: string
  meeting_id: string | null
  kind: EntryKind
  parameter_id: string | null
  meeting_parameter_id: string | null
  category_id: string | null
  stars: number | null
  points: number
  reason: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface LeaderboardRow {
  child_id: string
  full_name: string
  section_id: string
  patrol_id: string | null
  active: boolean
  season_id: string
  /** Everything: meeting points, manual points, ratings and the best evaluations. */
  total: number
  /** The part of the total that comes from evaluations (best 2 of 3). */
  evaluation: number
}

export interface RatingAvg {
  child_id: string
  season_id: string
  category_id: string
  avg_stars: number
  ratings_count: number
}

export interface AttendanceRow {
  child_id: string
  held: number
  attended: number
}

/** Anything with English and Arabic names. */
export interface Named {
  name_en: string
  name_ar: string
}
