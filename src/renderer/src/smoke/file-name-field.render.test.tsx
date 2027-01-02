import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { NameRow, type TreeEdit } from '@renderer/features/files/file-tree'

afterEach(cleanup)

it('keeps a typed file name while its row is scrolled away', () => {
  const field = (edit: TreeEdit) => {
    cleanup()
    const row = { path: 'docs/a.md', name: 'a.md', depth: 0, folder: false }
    const props = { label: 'Name', problem: () => null, onFinish: async () => null }
    render(<NameRow row={row as never} edit={edit} {...props} />)
    return screen.getByRole<HTMLInputElement>('textbox')
  }
  const edit: TreeEdit = { kind: 'rename', path: 'docs/a.md' }
  fireEvent.change(field(edit), { target: { value: 'notes.md' } })
  const back = field(edit)
  expect(back.value).toBe('notes.md')
  expect(back.selectionStart).toBe(back.selectionEnd)
  expect(field({ ...edit }).value).toBe('a.md')
})
