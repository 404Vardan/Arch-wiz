import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StudioScene } from './components/3d/StudioScene';
import { Navbar } from './components/ui/Navbar';
import { HeroOverlay } from './components/ui/HeroOverlay';
import { ComponentIndexOverlay } from './components/ui/ComponentIndexOverlay';
import { ComponentDetailsModal } from './components/ui/ComponentDetailsModal';
import { ExecutionSection } from './components/ui/ExecutionSection';
import { CacheSection } from './components/ui/CacheSection';
import { PipelineSection } from './components/ui/PipelineSection';
import { FinalSection } from './components/ui/FinalSection';
import { Loader } from './components/ui/Loader';
import { InteractiveSimulatorModal } from './components/ui/InteractiveSimulatorModal';
import { BenchmarkModal } from './components/ui/BenchmarkModal';
import { QuizDrawer } from './components/ui/QuizDrawer';
import { SimulationLabModal } from './components/simulator/SimulationLabModal';
import { EXECUTION_STAGES } from './data/cpuData';
import { ComponentId, ExecutionStage } from './types';
import { audio } from './utils/audio';
import { scrollStore } from './stores/scrollStore';
import { getActiveSceneZone, isZoneActive, SCENE_ZONES, SceneZoneId } from './data/sceneZones';

const ZONE_HIGHLIGHTS: Partial<Record<SceneZoneId, ComponentId[]>> = {
  CACHE: ['CACHE', 'MEMORY'],
  PIPELINE: ['PIPELINE']
};

export const App: React.FC = () => {
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [activeComponentId, setActiveComponentId] = useState<ComponentId | null>(null);
  const [isSimulationLabOpen, setIsSimulationLabOpen] = useState<boolean>(false);
  const [isSimulatorOpen, setIsSimulatorOpen] = useState<boolean>(false);
  const [isBenchmarkOpen, setIsBenchmarkOpen] = useState<boolean>(false);
  const [isQuizOpen, setIsQuizOpen] = useState<boolean>(false);

  // Execution state
  const [currentStageIndex, setCurrentStageIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const activeZone = getActiveSceneZone(scrollProgress);

  // Three.js reads scrollStore every frame; React only re-renders on visible changes
  useEffect(() => {
    let last = -1;
    const unsubscribe = scrollStore.subscribe((progress) => {
      const settled = progress === scrollStore.targetProgress;
      const zoneChanged = getActiveSceneZone(progress) !== getActiveSceneZone(last);
      if (progress !== last && (settled || zoneChanged || Math.abs(progress - last) > 0.004)) {
        last = progress;
        setScrollProgress(progress);
      }
    });
    scrollStore.sync();
    return unsubscribe;
  }, []);

  const scrubbedStage = useRef(-1);

  // Leaving a zone closes its inspector and stops its playback
  useEffect(() => {
    setActiveComponentId(null);
    setIsPlaying(false);
    scrubbedStage.current = -1;
  }, [activeZone]);

  // Scrolling through the execution zone scrubs the stages. This must depend on scroll alone:
  // pausing or picking a stage by hand must not snap back to the scroll position.
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  useEffect(() => {
    if (isPlayingRef.current || !isZoneActive(scrollProgress, 'EXECUTION')) return;
    const { minProgress, maxProgress } = SCENE_ZONES.EXECUTION;
    const t = (scrollProgress - minProgress) / (maxProgress - minProgress);
    const stage = Math.min(EXECUTION_STAGES.length - 1, Math.floor(t * EXECUTION_STAGES.length));
    if (stage === scrubbedStage.current) return; // still on the same scroll step
    scrubbedStage.current = stage;
    setCurrentStageIndex(stage);
  }, [scrollProgress]);

  // Autoplay loop for execution demo with audio synchronization
  useEffect(() => {
    if (!isPlaying) return;
    if (currentStageIndex >= EXECUTION_STAGES.length - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      const next = currentStageIndex + 1;
      audio.playStep();
      if (next === 3) audio.playAluChime();
      setCurrentStageIndex(next);
    }, 1800);
    return () => clearTimeout(timer);
  }, [isPlaying, currentStageIndex]);

  // Programmatic scroll helper
  const scrollToProgress = useCallback((prog: number) => {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: prog * maxScroll, behavior: reduceMotion ? 'auto' : 'smooth' });
  }, []);

  // Current active execution stage
  const currentStage: ExecutionStage | null =
    activeZone === 'EXECUTION' ? EXECUTION_STAGES[currentStageIndex].id : null;
  const highlightedComponents: ComponentId[] =
    activeZone === 'EXECUTION' ? EXECUTION_STAGES[currentStageIndex].activeComponents : ZONE_HIGHLIGHTS[activeZone] ?? [];

  // Hero opacity: 1.0 from 0 to 0.06, fades out smoothly to 0.0 by 0.12 (end of HERO zone)
  const heroOpacity = Math.max(0, Math.min(1, 1 - (scrollProgress - 0.05) / (0.12 - 0.05)));

  const selectComponent = useCallback((id: ComponentId) => {
    setIsQuizOpen(false);
    setActiveComponentId(id);
  }, []);

  // Are any full-screen or high-priority modals open?
  const isAnyModalOpen = isSimulationLabOpen || isSimulatorOpen || isBenchmarkOpen || isQuizOpen;
  const isInspectorOpen = !!activeComponentId;

  return (
    <div style={{ position: 'relative', width: '100%', minHeight: '100vh' }}>
      {/* 1. Initial Loading Screen */}
      {!isLoaded && <Loader onEnter={() => setIsLoaded(true)} />}

      {/* 2. Sticky Navbar with Audio Controls, Benchmark, Quiz & Simulator triggers */}
      <Navbar
        scrollProgress={scrollProgress}
        onNavigate={scrollToProgress}
        onOpenSimulationLab={() => setIsSimulationLabOpen(true)}
        onOpenSimulator={() => setIsSimulatorOpen(true)}
        onOpenBenchmark={() => setIsBenchmarkOpen(true)}
        onOpenQuiz={() => {
          setActiveComponentId(null); // both dock to the bottom-right corner
          setIsQuizOpen(true);
        }}
      />

      {/* 3. 3D Studio Canvas Scene (Fixed Background Viewport) */}
      <StudioScene
        scrollProgress={scrollProgress}
        activeComponentId={activeComponentId}
        onSelectComponent={selectComponent}
        highlightedComponents={highlightedComponents}
        currentStage={currentStage}
        isPaused={isSimulationLabOpen || isSimulatorOpen || isBenchmarkOpen}
      />

      {/* Dedicated Standalone 3D CPU Simulation Lab */}
      <SimulationLabModal
        isOpen={isSimulationLabOpen}
        onClose={() => setIsSimulationLabOpen(false)}
      />

      {/* 4. Section Overlays (Strictly Mutually Exclusive & Zero Overlap) */}
      {/* Hero Overlay (0.00 to 0.12) */}
      <HeroOverlay
        opacity={heroOpacity}
        onExplore={() => scrollToProgress(0.55)}
        onViewExecution={() => scrollToProgress(0.72)}
      />

      {/* Compact Component Index Overlay (0.45 to 0.65 during architecture exploration) */}
      <ComponentIndexOverlay
        scrollProgress={scrollProgress}
        activeComponentId={activeComponentId}
        onSelectComponent={selectComponent}
        isModalOpen={isAnyModalOpen || isInspectorOpen}
      />

      {/* Component Details Inspection Drawer / Modal */}
      <ComponentDetailsModal
        componentId={activeComponentId}
        onClose={() => setActiveComponentId(null)}
        onSelectComponent={selectComponent}
      />

      {/* Interactive Architecture Sandbox / Simulator Modal */}
      <InteractiveSimulatorModal
        isOpen={isSimulatorOpen}
        onClose={() => setIsSimulatorOpen(false)}
      />

      {/* COA Architecture Performance Benchmark Modal */}
      <BenchmarkModal
        isOpen={isBenchmarkOpen}
        onClose={() => setIsBenchmarkOpen(false)}
      />

      {/* COA Knowledge Challenge Drawer */}
      <QuizDrawer
        isOpen={isQuizOpen}
        onClose={() => setIsQuizOpen(false)}
      />

      {/* Instruction Execution Section (0.65 to 0.80) */}
      <ExecutionSection
        currentStageIndex={currentStageIndex}
        isPlaying={isPlaying}
        onPlayToggle={() => {
          if (!isPlaying && currentStageIndex === EXECUTION_STAGES.length - 1) setCurrentStageIndex(0);
          setIsPlaying(!isPlaying);
        }}
        onStep={() => {
          setIsPlaying(false);
          setCurrentStageIndex((prev) => (prev + 1) % EXECUTION_STAGES.length);
        }}
        onReset={() => {
          setIsPlaying(false);
          setCurrentStageIndex(0);
        }}
        onSelectStage={(idx) => {
          setIsPlaying(false);
          setCurrentStageIndex(idx);
        }}
        scrollProgress={scrollProgress}
        onOpenSimulationLab={() => setIsSimulationLabOpen(true)}
        isInspectorOpen={isInspectorOpen}
      />

      {/* Memory Cache Subsystem Section (0.80 to 0.89) */}
      <CacheSection
        scrollProgress={scrollProgress}
        isInspectorOpen={isInspectorOpen}
      />

      {/* 5-Stage Pipelining Section (0.89 to 0.95) */}
      <PipelineSection
        scrollProgress={scrollProgress}
        isInspectorOpen={isInspectorOpen}
      />

      {/* Final Closing Call-to-Action (0.95 to 1.00) */}
      <FinalSection
        scrollProgress={scrollProgress}
        onExplore={() => scrollToProgress(0.55)}
        onViewExecution={() => scrollToProgress(0.72)}
        onResetToTop={() => scrollToProgress(0)}
        onOpenSimulationLab={() => setIsSimulationLabOpen(true)}
        isInspectorOpen={isInspectorOpen}
      />

      {/* 5. Virtual Scroll Track (480vh: fine-grained physical scroll resolution without excessive fatigue) */}
      <div
        style={{
          width: '100%',
          height: '480vh',
          pointerEvents: 'none',
          position: 'relative'
        }}
      />
    </div>
  );
};

export default App;
