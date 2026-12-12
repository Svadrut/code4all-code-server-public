import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { assertAccountId } from './database.js'

export const LESSON_COUNT = 12

export interface Lesson {
  number: number
  name: string
  path: string
}

export const lessonsForWorkspace = (workspacePath: string): Lesson[] =>
  Array.from({ length: LESSON_COUNT }, (_, index) => ({
    number: index + 1,
    name: `Lesson ${index + 1}`,
    path: `${workspacePath}/code4all-lesson${index + 1}`,
  }))

export const isLessonPath = (workspacePath: string, candidate: string): boolean =>
  lessonsForWorkspace(workspacePath).some((lesson) => lesson.path === candidate)

export const parseLessonNumber = (value: string | undefined): number => {
  const lesson = Number(value)
  if (!Number.isInteger(lesson) || lesson < 1 || lesson > LESSON_COUNT || String(lesson) !== value) {
    throw new Error('Invalid lesson')
  }
  return lesson
}

// Reading student files for the admin live view. This runs as the auth service,
// which has read access to every workspace, so be strict about what gets read.

const MAX_FILE_BYTES = 1024 * 1024
const EXTENSIONS = new Set(['.css', '.csv', '.html', '.ipynb', '.js', '.json', '.md', '.py', '.txt'])
const FILE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._ -]{0,127}$/

const isViewable = (name: string): boolean => FILE_NAME.test(name) && EXTENSIONS.has(extname(name).toLowerCase())

const lessonDirectory = (root: string, accountId: string, lesson: number): string =>
  resolve(root, assertAccountId(accountId), `code4all-lesson${lesson}`)

export const listLessonFiles = (root: string, accountId: string, lesson: number): string[] =>
  readdirSync(lessonDirectory(root, accountId, lesson), { withFileTypes: true })
    .filter((entry) => entry.isFile() && isViewable(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))

export const readLessonFile = (root: string, accountId: string, lesson: number, fileName: string) => {
  // FILE_NAME has no slashes, so no ../ here; symlinks are checked below
  if (!isViewable(fileName)) throw new Error('Invalid file')

  const directory = realpathSync(lessonDirectory(root, accountId, lesson))
  const path = resolve(directory, fileName)
  if (lstatSync(path).isSymbolicLink() || !realpathSync(path).startsWith(directory + sep)) {
    throw new Error('Invalid file')
  }

  const stat = lstatSync(path)
  if (!stat.isFile()) throw new Error('Invalid file')
  if (stat.size > MAX_FILE_BYTES) throw new Error('File is too large for live viewing')
  return { content: readFileSync(path, 'utf8'), modifiedAt: stat.mtimeMs, size: stat.size }
}
