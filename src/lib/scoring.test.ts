import { describe, expect, it } from 'vitest'
import { attendancePct, formatPoints, parsePoints, rankRows, ratingPoints, sumPoints } from './scoring'
import { parseChildrenCsv, parseCsv } from './csv'
import { ageFrom, gradeLevel, sectionCodeFor } from './grades'

describe('grades and sections', () => {
  it('reads the grade labels used in the people export', () => {
    expect(gradeLevel('8th')).toBe(8)
    expect(gradeLevel('7th')).toBe(7)
    expect(gradeLevel('Grade 9')).toBe(9)
    expect(gradeLevel('Kindergarten')).toBe(0)
    expect(gradeLevel('First College Year')).toBe(13)
    expect(gradeLevel('Fourth College Year')).toBe(16)
    expect(gradeLevel('')).toBeNull()
    expect(gradeLevel('ناشيونال')).toBeNull()
  })
  it('puts grade 7 and above in Kashafeen, below in Ashbal', () => {
    expect(sectionCodeFor(7, null)).toBe('kashafeen')
    expect(sectionCodeFor(6, 15)).toBe('ashbal')        // grade wins over age
    expect(sectionCodeFor(13, null)).toBe('kashafeen')
    expect(sectionCodeFor(0, null)).toBe('ashbal')
    expect(sectionCodeFor(null, 13)).toBe('kashafeen')  // falls back to age
    expect(sectionCodeFor(null, null)).toBeNull()
  })
  it('computes age from a birthdate', () => {
    const today = new Date(2026, 11, 10) // 10 Dec 2026
    expect(ageFrom('2013-08-01', today)).toBe(13)
    expect(ageFrom('2013-12-10', today)).toBe(13)
    expect(ageFrom('2013-12-11', today)).toBe(12)
    expect(ageFrom(null, today)).toBeNull()
  })
})

describe('ratingPoints', () => {
  it('multiplies stars by the category value', () => {
    expect(ratingPoints(4, 2)).toBe(8)
    expect(ratingPoints(1, 5)).toBe(5)
  })
  it('rejects stars outside 1–5', () => {
    expect(() => ratingPoints(0, 2)).toThrow()
    expect(() => ratingPoints(6, 2)).toThrow()
    expect(() => ratingPoints(2.5, 2)).toThrow()
  })
})

describe('sumPoints', () => {
  it('adds positives and negatives', () => {
    expect(sumPoints([{ points: 10 }, { points: 5 }, { points: -5 }, { points: 8 }])).toBe(18)
  })
  it('is 0 for no entries', () => {
    expect(sumPoints([])).toBe(0)
  })
})

describe('attendancePct', () => {
  it('rounds to a whole percent', () => {
    expect(attendancePct(3, 2)).toBe(67)
  })
  it('is null when no meetings were held', () => {
    expect(attendancePct(0, 0)).toBeNull()
  })
  it('never exceeds 100', () => {
    expect(attendancePct(2, 3)).toBe(100)
  })
})

describe('rankRows', () => {
  it('sorts by total and shares ranks on ties', () => {
    const ranked = rankRows([
      { full_name: 'Omar', total: 10 },
      { full_name: 'Ali', total: 30 },
      { full_name: 'Sara', total: 10 },
      { full_name: 'Rami', total: 5 },
    ])
    expect(ranked.map((r) => [r.full_name, r.rank])).toEqual([
      ['Ali', 1], ['Omar', 2], ['Sara', 2], ['Rami', 4],
    ])
  })
})

describe('points input', () => {
  it('parses signed whole numbers', () => {
    expect(parsePoints('+5')).toBe(5)
    expect(parsePoints(' -3 ')).toBe(-3)
    expect(parsePoints('0')).toBeNull()
    expect(parsePoints('2.5')).toBeNull()
    expect(parsePoints('abc')).toBeNull()
  })
  it('formats with a sign', () => {
    expect(formatPoints(5)).toBe('+5')
    expect(formatPoints(-5)).toBe('-5')
    expect(formatPoints(0)).toBe('0')
  })
})

describe('CSV', () => {
  it('handles quotes, commas and CRLF', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3\r\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ])
  })
  it('detects semicolon delimiters (Excel in some locales)', () => {
    expect(parseCsv('x;y\n1;2')).toEqual([['x', 'y'], ['1', '2']])
  })
  it('parses a children file with a header and reports bad lines', () => {
    const { rows, errors } = parseChildrenCsv(
      'Name,Section,Patrol,Phone\nAli Hassan,Ashbal,Lions,70123456\n,Ashbal,,\nSara,Kashafeen,,',
    )
    expect(rows).toEqual([
      { full_name: 'Ali Hassan', section: 'Ashbal', patrol: 'Lions', phone: '70123456' },
      { full_name: 'Sara', section: 'Kashafeen', patrol: '', phone: '' },
    ])
    expect(errors).toEqual(['Line 3: missing name'])
  })
})
