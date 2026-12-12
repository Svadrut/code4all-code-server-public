import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { LESSON_COUNT } from '../src/lessons.js'

interface Notebook {
  cells: Array<{ cell_type: string; source: string[] }>
}

test('every lesson has a README and the expected starter file', () => {
  for (let lessonNumber = 1; lessonNumber <= LESSON_COUNT; lessonNumber += 1) {
    const lessonDirectory = resolve(`deploy/lessons/code4all-lesson${lessonNumber}`)
    const readme = readFileSync(resolve(lessonDirectory, 'README.md'), 'utf8')
    assert.match(readme, new RegExp(`^# Lesson ${lessonNumber}$`, 'm'))
    assert.match(readme, /^## Vocabulary$/m)
    assert.match(readme, /^## Examples$/m)
    assert.match(readme, /^## Individual practice$/m)

    if (lessonNumber === 3) {
      assert.ok(existsSync(resolve(lessonDirectory, 'practice.ipynb')))
      assert.equal(existsSync(resolve(lessonDirectory, 'practice.py')), false)
      continue
    }

    assert.equal(
      readFileSync(resolve(lessonDirectory, 'practice.py'), 'utf8'),
      '# Write your program here.\n',
    )
  }
})

test('lesson 3 notebook resets before running the student program', () => {
  const notebook = JSON.parse(
    readFileSync(resolve('deploy/lessons/code4all-lesson3/practice.ipynb'), 'utf8'),
  ) as Notebook

  assert.deepEqual(notebook.cells, [
    {
      cell_type: 'code',
      execution_count: null,
      metadata: {},
      outputs: [],
      source: [
        'from ColabTurtlePlus.Turtle import *\n',
        'clearscreen()\n',
        '\n',
        '# Write your program here.',
      ],
    },
  ])
})
