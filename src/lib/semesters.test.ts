import { describe, expect, it } from 'vitest'
import { semesterAfter, semesterFor, suggestSemesterName } from './semesters'

describe('semesters', () => {
  const d = (s: string) => new Date(s + 'T12:00')
  it('names the running or upcoming semester', () => {
    expect(semesterFor(d('2026-12-10'))).toBe('Spring 2027')   // between semesters → next spring
    expect(semesterFor(d('2027-01-15'))).toBe('Spring 2027')
    expect(semesterFor(d('2027-03-01'))).toBe('Spring 2027')
    expect(semesterFor(d('2027-05-10'))).toBe('Spring 2027')
    expect(semesterFor(d('2027-05-20'))).toBe('Summer 2027')   // gap before summer → summer
    expect(semesterFor(d('2027-08-01'))).toBe('Summer 2027')
    expect(semesterFor(d('2027-11-05'))).toBe('Summer 2027')
    expect(semesterFor(d('2027-11-20'))).toBe('Spring 2028')
  })
  it('steps to the next semester', () => {
    expect(semesterAfter('Spring 2027')).toBe('Summer 2027')
    expect(semesterAfter('summer 2027')).toBe('Spring 2028')
    expect(semesterAfter('Season 1')).toBeNull()
  })
  it('suggests the next one when today’s already exists', () => {
    expect(suggestSemesterName(d('2027-03-01'), 'Spring 2027')).toBe('Summer 2027')
    expect(suggestSemesterName(d('2027-06-20'), 'Spring 2027')).toBe('Summer 2027')
  })
})
