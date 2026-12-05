import { LocalMatteStatus } from './LocalMatteStatus'
import { useLocalMatteReadiness } from '../lib/useLocalMatteReadiness'
import { useLanguage } from '../i18n/context'
import { localMatteLabel } from '../lib/localMatte'

export default function SequenceMatteOption({enabled, change}: {enabled:boolean; change:(enabled:boolean)=>void}) {
  const {lang} = useLanguage()
  const readiness = useLocalMatteReadiness()
  return <div><label><input type="checkbox" checked={enabled} disabled={readiness.state !== 'ready'}
    onChange={e => change(e.target.checked)}/> {localMatteLabel[lang]}</label>
    <LocalMatteStatus {...readiness}/>
  </div>
}
