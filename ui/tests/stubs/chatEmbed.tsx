/**
 * A stand-in for the host's `ChatEmbed`: its `aboveComposer`, one composer box
 * and a Send that calls `onSend` the way the host does (with a `sendId`, the
 * text handed back when `onSend` rejects). `lastEmbed` is the props of the last
 * render, so a test can drive `onRead`.
 */

import { useState } from 'react'
import type { ChatEmbedProps } from '@kirocrew/app-sdk'

export const lastEmbed: { props: ChatEmbedProps | null } = { props: null }

export function StubChatEmbed(props: ChatEmbedProps) {
  lastEmbed.props = props
  const [text, setText] = useState('')
  const send = async () => {
    const sent = text
    setText('')
    try {
      await props.onSend?.(sent, { sendId: 'send-1' })
    } catch {
      setText(sent)
    }
  }
  return (
    <div data-embed={props.slotKey}>
      {props.aboveComposer}
      <textarea aria-label="Message" placeholder={props.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" onClick={() => void send()}>
        Send
      </button>
    </div>
  )
}
