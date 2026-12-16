/**
 * Top-level router + layout — Horizon Pharmacy Waste & Refunds.
 *
 *   home/       — Maya's landing page: story, live KPIs, today's actions
 *   expiring/   — Expiring Soon (heat grid + transfer action)
 *   wastage/    — Log Waste form + Wastage Review approval queue
 *   claims/     — Refund Claims tracker
 *   transfers/  — inter-clinic transfer requests
 *   analytics/  — warehouse charts + embedded AI/BI dashboard
 *   reference/  — admin reference data
 *   chat/       — the assistant (dock + full-page conversations)
 *   platform/   — Databricks Data + AI pitch page
 *
 * Chrome (sidebar + header with role switcher) lives in shell/.
 */
import { createBrowserRouter, RouterProvider, Outlet } from 'react-router';
import { SidebarInset, SidebarProvider } from '@databricks/appkit-ui/react';

import { AppSidebar } from '@/shell/AppSidebar';
import { AppHeader } from '@/shell/AppHeader';
import { HomeView } from '@/home/HomeView';
import { ChatView } from '@/chat/ChatView';
import { ChatDock } from '@/chat/ChatDock';
import { ExpiringView } from '@/expiring/ExpiringView';
import { LogWasteView } from '@/wastage/LogWasteView';
import { WastageReviewView } from '@/wastage/WastageReviewView';
import { ClaimsView } from '@/claims/ClaimsView';
import { TransfersView } from '@/transfers/TransfersView';
import { AnalyticsView } from '@/analytics/AnalyticsView';
import { ReferenceView } from '@/reference/ReferenceView';
import { PlatformView } from '@/platform/PlatformView';
import { SessionProvider } from '@/lib/api';
import { RoleProvider } from '@/lib/role';
import { RouteError } from './RouteError';

function Layout() {
  return (
    <SessionProvider>
      <RoleProvider>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset className="min-w-0">
            <AppHeader />
            {/* pb-28: the floating "Ask the assistant" button sits over the bottom of every page. */}
            <div className="flex-1 min-h-0 pb-28">
              <Outlet />
            </div>
          </SidebarInset>
          <ChatDock />
        </SidebarProvider>
      </RoleProvider>
    </SessionProvider>
  );
}

// When this app runs inside the Demo Prompt Generator's preview proxy, a
// client-side shim publishes `window.__PREVIEW_BASENAME__`; react-router
// strips that prefix before matching routes.
declare global {
  interface Window {
    __PREVIEW_BASENAME__?: string;
  }
}
const PREVIEW_BASENAME = typeof window !== 'undefined' ? window.__PREVIEW_BASENAME__ : undefined;

const router = createBrowserRouter(
  [
    {
      element: <Layout />,
      errorElement: <RouteError />,
      children: [
        { path: '/', element: <HomeView /> },
        { path: '/c/:id', element: <ChatView /> },
        { path: '/expiring', element: <ExpiringView /> },
        { path: '/log-waste', element: <LogWasteView /> },
        { path: '/wastage-review', element: <WastageReviewView /> },
        { path: '/claims', element: <ClaimsView /> },
        { path: '/transfers', element: <TransfersView /> },
        { path: '/analytics', element: <AnalyticsView /> },
        { path: '/reference', element: <ReferenceView /> },
        { path: '/platform', element: <PlatformView /> },
      ],
    },
  ],
  PREVIEW_BASENAME ? { basename: PREVIEW_BASENAME } : undefined,
);

export default function App() {
  return <RouterProvider router={router} />;
}
