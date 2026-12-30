import { Switch, Route, Router, Redirect, useLocation } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { lazy, Suspense } from "react";
import { Loader2 } from "lucide-react";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import { EditModeProvider, useEditMode } from "@/components/EditModeProvider";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import Layout from "@/components/Layout";

// 라우트별 코드 스플릿 — 페이지를 처음 열 때만 해당 청크를 받아온다.
// 특히 /capitalism 은 357KB 시계열 JSON + framer-motion + 리치에디터를 끌고 와서,
// 분리하면 초기 번들에서 그만큼이 빠진다(다른 페이지 첫 로딩이 가벼워짐).
const Discover = lazy(() => import("@/pages/Discover"));
const Accounts = lazy(() => import("@/pages/Accounts"));
const Feed = lazy(() => import("@/pages/Feed"));
const Congress = lazy(() => import("@/pages/Congress"));
const Insider = lazy(() => import("@/pages/Insider"));
const Interest = lazy(() => import("@/pages/Interest"));
const Capitalism = lazy(() => import("@/pages/Capitalism"));
const InternationalTimeline = lazy(() => import("@/pages/InternationalTimeline"));
const GraphCompare = lazy(() => import("@/pages/GraphCompare"));
const Fed = lazy(() => import("@/pages/Fed"));
const LiquidityBeta = lazy(() => import("@/pages/LiquidityBeta")); // 미국 유동성 A안(구 베타) — Recharts Sankey 포함, 코드 스플릿
const LiquidityRead = lazy(() => import("@/pages/LiquidityRead")); // 미국 유동성 B안(문장 중심 재설계) — A안과 나란히
const Meetings = lazy(() => import("@/pages/Meetings"));
const MeetingDetail = lazy(() => import("@/pages/MeetingDetail"));
const World = lazy(() => import("@/pages/World"));
// 블록체인 구조 — 작업 일시 중단(paused). 재개 시 아래 줄과 라우트 주석 해제.
// const BlockchainLearn = lazy(() => import("@/pages/BlockchainLearn"));
// CLO 모니터 — 작업 중단(paused). 라우트/페이지 코드는 보존, 재개 시 아래 두 줄 주석 해제.
// const Clo = lazy(() => import("@/pages/Clo"));
const Settings = lazy(() => import("@/pages/Settings"));
const NotFound = lazy(() => import("@/pages/not-found"));
const Companion = lazy(() => import("@/components/companion/Companion"));

function PageFallback() {
  return (
    <div className="flex items-center justify-center py-24 text-muted-foreground">
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  );
}

// 페이지 렌더 예외를 여기서 가둔다 — 사이드바(Layout)는 살리고 크래시한 페이지만 폴백.
// resetKey=location+mode 라 다른 탭 이동 또는 발표↔편집 전환 시 자동 복구(편집 모드 크래시 → 발표 모드로 탈출).
function BoundedRouter() {
  const [location] = useLocation();
  const { mode } = useEditMode();
  return (
    <ErrorBoundary resetKey={`${location}:${mode}`}>
      <AppRouter />
    </ErrorBoundary>
  );
}

function AppRouter() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Switch>
        <Route path="/" component={Discover} />
        <Route path="/accounts" component={Accounts} />
        <Route path="/feed" component={Feed} />
        <Route path="/congress" component={Congress} />
        <Route path="/insider" component={Insider} />
        <Route path="/interest" component={Interest} />
        <Route path="/capitalism" component={Capitalism} />
        <Route path="/capitalism/insights" component={Capitalism} />
        <Route path="/international-timeline" component={InternationalTimeline} />
        <Route path="/graph-compare" component={GraphCompare} />
        <Route path="/graph-compare-experiment"><Redirect to="/graph-compare" replace /></Route>
        <Route path="/fed" component={Fed} />
        <Route path="/liquidity" component={LiquidityBeta} />
        <Route path="/liquidity-read" component={LiquidityRead} />
        <Route path="/meetings" component={Meetings} />
        <Route path="/meetings/page/:page" component={Meetings} />
        <Route path="/meetings/:id/recordings/:recordingId/transcript/:version/:segment" component={MeetingDetail} />
        <Route path="/meetings/:id/recordings/:recordingId" component={MeetingDetail} />
        <Route path="/meetings/:id/from/:page/trash" component={MeetingDetail} />
        <Route path="/meetings/:id/trash" component={MeetingDetail} />
        <Route path="/meetings/:id/transcript/:version/:segment" component={MeetingDetail} />
        <Route path="/meetings/:id/from/:page" component={MeetingDetail} />
        <Route path="/meetings/:id" component={MeetingDetail} />
        <Route path="/world" component={World} />
        {/* <Route path="/learn/blockchain" component={BlockchainLearn} /> */}
        {/* <Route path="/clo" component={Clo} /> */}
        <Route path="/settings" component={Settings} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <EditModeProvider>
          <TooltipProvider>
            <Toaster />
            <Router hook={useHashLocation}>
              <Layout>
                <BoundedRouter />
                <ErrorBoundary><Suspense fallback={null}><Companion /></Suspense></ErrorBoundary>
              </Layout>
            </Router>
          </TooltipProvider>
        </EditModeProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
