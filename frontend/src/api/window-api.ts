/**
 * 可选的页面级调试/核对 API：把看板与验收的核心服务挂到 window.patrolBoard，
 * 便于自动化验收按原编号核对状态；正常用户流程不依赖它。
 */
import { getDashboardData, getDashboardSnapshotSync, getRouteDetail, runAction } from '@/api/local-service'
import { allRowsSync } from '@/data/local-store'
import { acceptRouteShift, reviewCheckin } from '@/domain/acceptance'

export function installWindowApi(): void {
  if (typeof window === 'undefined') return
  const api = {
    version: '1.1.0',
    getSnapshotSync: () => getDashboardSnapshotSync(),
    getDashboard: () => getDashboardData(),
    getRouteDetail,
    allRowsSync,
    acceptRouteShift,
    reviewCheckin,
    confirmCheckin: (checkinId: number) => runAction('checkin', checkinId, '登记签到'),
  }
  ;(window as unknown as { patrolBoard: typeof api }).patrolBoard = api
}
