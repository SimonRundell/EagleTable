/**
 * A small transient notification, used for rejected actions ("not
 * enough movement", "out of charge range") so a mistaken click doesn't
 * fail silently.
 *
 * @param {object} props
 * @param {string | null} props.message
 * @param {() => void} props.onDismiss
 * @returns {JSX.Element | null}
 */
import { useEffect } from 'react'

const AUTO_DISMISS_MS = 5000

export default function Toast({ message, onDismiss }) {
  useEffect(() => {
    if (!message) return undefined
    const timer = setTimeout(onDismiss, AUTO_DISMISS_MS)
    return () => clearTimeout(timer)
  }, [message, onDismiss])

  if (!message) return null

  return (
    <div className="toast" role="alert">
      <span>{message}</span>
      <button type="button" className="toast-dismiss" onClick={onDismiss} aria-label="Dismiss">
        &times;
      </button>
    </div>
  )
}
