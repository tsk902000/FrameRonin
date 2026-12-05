import type { NpcIssue } from '../../lib/npcLibrary'
import type { NpcCopy } from './npcCopy'

export default function NpcIssueList({ issues, copy }: { issues: readonly NpcIssue[]; copy: NpcCopy }) {
  return <ul className="npc-lib-issues">
    {issues.slice(0, 12).map((issue, index) => <li key={`${issue.path}-${index}`}>
      <code>{issue.path}</code> {copy.issue[issue.code]}{issue.detail ? ` (${issue.detail})` : ''}
    </li>)}
    {issues.length > 12 && <li>…</li>}
  </ul>
}
