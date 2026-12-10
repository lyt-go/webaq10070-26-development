import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    // 部署验证 → 镜像层缺项办理路径（独立页面，按需加载）
    {
      path: '/deploy/gaps',
      name: 'deploy-gaps-index',
      component: () => import('@/views/DeployGapsView.vue'),
      props: { deployId: '' },
    },
    {
      path: '/deploy/gaps/:deployId',
      name: 'deploy-gaps',
      component: () => import('@/views/DeployGapsView.vue'),
      props: true,
    },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
