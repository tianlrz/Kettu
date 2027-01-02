import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MotionGlobalConfig } from 'motion/react'
import { expect, it } from 'vitest'
import type { CommentThread } from '@shared/artifact-comments'
import { ThreadPop } from '@renderer/features/artifacts/comment-pop'

MotionGlobalConfig.skipAnimations = true
const thread = { anchor: {}, comments: [{ n: 1, author: 'user', body: 'a' }], resolvedAt: null }
const shared = { artifactId: 'a1', n: 1, versions: null, at: null, onClose() {}, onRepin: null }

it('keeps a typed reply with its thread until it is sent', async () => {
  let end: (sent: boolean) => void = () => {}
  const request = () =>
    new Promise((ok, no) => (end = (sent) => (sent ? ok(null) : no(new Error('off')))))
  Object.assign(window.kettu, { agents: { ...window.kettu.agents, request } })
  const box = () => screen.getByRole<HTMLTextAreaElement>('textbox')
  const reopened = (id = 't1') => {
    cleanup()
    render(<ThreadPop {...shared} thread={{ ...thread, id } as unknown as CommentThread} />)
    return box().value
  }
  reopened()
  fireEvent.change(box(), { target: { value: 'Still wide' } })
  expect(reopened('t2')).toBe('')
  for (const sent of [false, true]) {
    expect(reopened()).toBe('Still wide')
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(reopened()).toBe('')
    cleanup()
    await act(async () => end(sent))
  }
  expect(reopened()).toBe('')
})
