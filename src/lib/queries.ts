import { useQuery, type QueryClient } from '@tanstack/react-query'
import { useAuth } from './auth'
import { api, qs } from './api'
import type {
  AttendanceRow, Child, Evaluation, LeaderboardRow, Meeting, MeetingParameter, Parameter, Patrol, Profile,
  RatingAvg, RatingCategory, ScoreEntry, Season, Section,
} from './types'

export const keys = {
  sections: ['sections'],
  patrols: ['patrols'],
  children: ['children'],
  seasons: ['seasons'],
  parameters: ['parameters'],
  categories: ['categories'],
  profiles: ['profiles'],
  meetings: ['meetings'],
  meeting: (id: string) => ['meeting', id],
  entries: ['entries'],
  leaderboard: ['leaderboard'],
  ratingAvgs: ['ratingAvgs'],
  attendance: ['attendance'],
  evaluations: ['evaluations'],
} as const

/** Call after any change to score entries so totals everywhere refresh. */
export function invalidateScores(qc: QueryClient) {
  for (const key of [keys.entries, keys.leaderboard, keys.ratingAvgs, keys.attendance]) {
    qc.invalidateQueries({ queryKey: key })
  }
}

export const useSections = () => useQuery({
  queryKey: keys.sections, queryFn: () => api.get<Section[]>('/sections'), staleTime: Infinity,
})

/** The signed-in leader's default group (falls back to the first group). Null until sections load. */
export function useDefaultSectionId() {
  const { profile } = useAuth()
  const { data: sections } = useSections()
  return sections?.find((x) => x.id === profile?.section_id)?.id ?? sections?.[0]?.id ?? null
}

export const usePatrols = () => useQuery({ queryKey: keys.patrols, queryFn: () => api.get<Patrol[]>('/patrols') })

export const useChildren = () => useQuery({ queryKey: keys.children, queryFn: () => api.get<Child[]>('/children') })

export const useSeasons = () => useQuery({ queryKey: keys.seasons, queryFn: () => api.get<Season[]>('/seasons') })

/** The season currently open for scoring. */
export function useCurrentSeason() {
  const q = useSeasons()
  return { ...q, data: q.data?.find((s) => s.is_current) ?? q.data?.[0] }
}

export const useParameters = () => useQuery({ queryKey: keys.parameters, queryFn: () => api.get<Parameter[]>('/parameters') })

export const useCategories = () => useQuery({ queryKey: keys.categories, queryFn: () => api.get<RatingCategory[]>('/categories') })

export const useProfiles = () => useQuery({ queryKey: keys.profiles, queryFn: () => api.get<Profile[]>('/profiles') })

/** id → display name, for "by whom" columns. */
export function useProfileNames() {
  const { data } = useProfiles()
  return new Map((data ?? []).map((p) => [p.id, p.full_name || p.email || '—']))
}

export const useMeetings = (seasonId: string | undefined) => useQuery({
  queryKey: [...keys.meetings, seasonId],
  enabled: Boolean(seasonId),
  queryFn: () => api.get<Meeting[]>(`/meetings${qs({ season: seasonId })}`),
})

export const useMeeting = (id: string) => useQuery({
  queryKey: keys.meeting(id),
  queryFn: () => api.get<{ meeting: Meeting | null; weekly: MeetingParameter[] }>(`/meetings/${id}`),
})

export const useMeetingEntries = (meetingId: string) => useQuery({
  queryKey: [...keys.entries, 'meeting', meetingId],
  queryFn: () => api.get<ScoreEntry[]>(`/entries${qs({ meeting: meetingId })}`),
})

export interface EntryWithRefs extends ScoreEntry {
  parameter: { name_en: string; name_ar: string } | null
  meeting_parameter: { name: string } | null
  category: { name_en: string; name_ar: string } | null
  meeting: { date: string; title: string | null } | null
}

export const useChildEntries = (childId: string, seasonId: string | undefined) => useQuery({
  queryKey: [...keys.entries, 'child', childId, seasonId],
  enabled: Boolean(seasonId),
  queryFn: () => api.get<EntryWithRefs[]>(`/entries${qs({ child: childId, season: seasonId })}`),
})

export const fetchSeasonEntries = (seasonId: string) => api.get<EntryWithRefs[]>(`/entries${qs({ season: seasonId })}`)

export const useLeaderboard = (seasonId: string | undefined) => useQuery({
  queryKey: [...keys.leaderboard, seasonId],
  enabled: Boolean(seasonId),
  queryFn: () => api.get<LeaderboardRow[]>(`/leaderboard${qs({ season: seasonId })}`),
})

export const useRatingAvgs = (seasonId: string | undefined) => useQuery({
  queryKey: [...keys.ratingAvgs, seasonId],
  enabled: Boolean(seasonId),
  queryFn: () => api.get<RatingAvg[]>(`/rating-avgs${qs({ season: seasonId })}`),
})

export const useEvaluations = (seasonId: string | undefined) => useQuery({
  queryKey: [...keys.evaluations, seasonId],
  enabled: Boolean(seasonId),
  queryFn: () => api.get<Evaluation[]>(`/evaluations${qs({ season: seasonId })}`),
})

export const useAttendance = (
  seasonId: string | undefined, sectionId: string | null, from: string | null, to: string | null,
) => useQuery({
  queryKey: [...keys.attendance, seasonId, sectionId, from, to],
  enabled: Boolean(seasonId),
  queryFn: () => api.get<AttendanceRow[]>(`/attendance${qs({ season: seasonId, section: sectionId, from, to })}`),
})
