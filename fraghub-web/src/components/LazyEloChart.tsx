import { lazy, Suspense, type ComponentProps } from 'react'
import { LoadingSpinner } from '@/components/ui'

// O recharts pesa ~400 kB: só baixa quando um perfil mostra o gráfico.
const EloChartImpl = lazy(() => import('./EloChart').then((m) => ({ default: m.EloChart })))

export function EloChart(props: ComponentProps<typeof EloChartImpl>) {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <EloChartImpl {...props} />
    </Suspense>
  )
}
