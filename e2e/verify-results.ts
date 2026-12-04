// Fails a full browser run that passed only because tests went missing, were
// skipped or needed a retry. e2e/run.ts runs this after every full run.
// Raise MINIMUM_TESTS when adding journeys.
import { readFile } from 'node:fs/promises'

const MINIMUM_TESTS = 22
const file = 'state/design-overhaul/results.json'

let stats: {
  expected: number
  unexpected: number
  skipped: number
  flaky: number
}
try {
  ;({ stats } = JSON.parse(await readFile(file, 'utf8')))
} catch (error) {
  console.error(
    `Browser results are missing or unreadable (${file}): ${error instanceof Error ? error.message : error}`
  )
  process.exit(1)
}
const problems = [
  stats.unexpected && `${stats.unexpected} failed`,
  stats.skipped && `${stats.skipped} skipped`,
  stats.flaky && `${stats.flaky} flaky`,
  stats.expected < MINIMUM_TESTS &&
    `only ${stats.expected} passed, expected at least ${MINIMUM_TESTS}`
].filter(Boolean)
console.log(
  `Browser results: ${stats.expected} passed, ${stats.unexpected} failed, ${stats.skipped} skipped, ${stats.flaky} flaky`
)
if (problems.length) {
  console.error('Browser suite is incomplete: ' + problems.join(', '))
  process.exit(1)
}
