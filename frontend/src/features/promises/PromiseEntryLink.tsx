import { useContext } from 'react'
import { Link } from 'react-router'
import { QueryClientContext } from '@tanstack/react-query'
import { MessageSquareQuote } from 'lucide-react'
import { usePromiseLedger } from './usePromises'
import './promises.css'

/** The one way into the ledger from a site screen: "Said on site", with the count of promised photos missing
 *  (before any analysis: how many were promised, in a quiet badge).
 *  Renders nothing outside a QueryClientProvider (isolated screen tests). */
export function PromiseEntryLink({ siteId }: { siteId: string }) {
  return useContext(QueryClientContext) ? <Entry siteId={siteId} /> : null
}

function Entry({ siteId }: { siteId: string }) {
  const { data } = usePromiseLedger(siteId)
  if (!data || data.counts.promised === 0) return null
  const missing = data.counts.missing
  return (
    <Link
      to={'/sites/' + encodeURIComponent(siteId) + '/promises'}
      className="rs-entry"
      aria-label={`Said on site: ${data.counts.promised} photos promised${missing ? `, ${missing} not in the visit` : ''}`}
    >
      <MessageSquareQuote size={14} aria-hidden /> Said on site
      {missing > 0 ? <b>{missing}</b> : !data.analysed && <b className="rs-entry__count">{data.counts.promised}</b>}
    </Link>
  )
}
