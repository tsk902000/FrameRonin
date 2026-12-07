import HomeGroups from './home/HomeGroups'
import HomeStart from './home/HomeStart'
import { useHomeTools } from './home/useHomeTools'
import type { HomeSelect } from './home/appMode'
import './home/home.css'

export type { AppMode } from './home/appMode'

interface Props {
  onSelect: HomeSelect
}

/** The standard home: the common jobs first, then every tool in folding groups with a search box. */
export default function ModeSelector({ onSelect }: Props) {
  const tools = useHomeTools(onSelect)
  return <div className="home-standard">
    <HomeStart onSelect={onSelect} />
    <HomeGroups tools={tools} />
  </div>
}
