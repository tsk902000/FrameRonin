import { Button } from 'antd'
import { useLanguage } from '../i18n/context'
import { localMatteSetup } from '../lib/localMatte'
import type { useLocalMatteReadiness } from '../lib/useLocalMatteReadiness'

export function LocalMatteStatus({state,retry}: ReturnType<typeof useLocalMatteReadiness>) {
  const {lang} = useLanguage()
  const copy = {
    en:{checking:'Checking the native API…', ready:'U²-Net small is ready on the local API host.',
      setup:'Run these commands from the repository in the native API’s Python environment.', busy:'Local segmentation is busy.',
      native:'Use the native API and Vite on the same computer for local AI. From the repository, start the API and frontend in separate terminals, then open Vite on localhost.',
      retry:'Check again'},
    zh:{checking:'正在检查本机 API…',ready:'本机 API 的 U²-Net small 已就绪。',setup:'请在仓库目录中使用本机 API 的 Python 环境运行以下命令。',busy:'本机分割任务正在运行。',
      native:'本地 AI 需要在同一台计算机上运行原生 API 和 Vite。请在仓库目录中使用不同终端启动两者，然后通过 localhost 打开 Vite。',retry:'重新检查'},
    ja:{checking:'ネイティブ API を確認中…',ready:'ローカル API で U²-Net small を使用できます。',setup:'リポジトリでネイティブ API の Python 環境を使い、次のコマンドを実行してください。',busy:'ローカルの切り抜き処理を実行中です。',
      native:'ローカル AI には同じコンピューター上のネイティブ API と Vite が必要です。リポジトリで別々の端末から起動し、localhost で Vite を開いてください。',retry:'再確認'},
  }[lang]
  return <div role="status">{copy[state]}
    {(state === 'setup' || state === 'native') && <><br/><code>{state === 'native' ? 'python -m pip install -r backend/requirements.txt onnxruntime' : 'python -m pip install onnxruntime'}</code>
      <br/><code>{localMatteSetup}</code></>}
    {state === 'native' && <><br/><code>python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8098</code>
      <br/><code>{/Win/i.test(navigator.platform) ? '$env:SPRITEBOOK_API_PORT="8098"' : 'export SPRITEBOOK_API_PORT=8098'}</code>
      <br/><code>npm --prefix frontend ci</code>
      <br/><code>npm --prefix frontend run dev -- --host 127.0.0.1 --port 5188</code></>}
    {state !== 'ready' && state !== 'checking' && <Button size="small" onClick={retry}>{copy.retry}</Button>}
  </div>
}
