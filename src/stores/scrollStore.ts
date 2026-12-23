// High-performance direct-reference scroll & animation store
// Decouples high-frequency 60-120fps camera lerp from React state re-renders

class ScrollStore {
  public currentProgress: number = 0;
  public targetProgress: number = 0;
  private listeners: Set<(progress: number) => void> = new Set();
  private isLerping: boolean = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.init();
    }
  }

  private init() {
    window.addEventListener('scroll', this.sync, { passive: true });
    window.addEventListener('resize', this.sync, { passive: true });
  }

  /** Reads the current scroll position. Call once the page has its full height. */
  public sync = () => {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll <= 0) return;
    this.setTarget(window.scrollY / maxScroll);
  };

  private startLerpLoop() {
    if (this.isLerping) return;
    this.isLerping = true;

    let previous = performance.now();
    const loop = (now: number) => {
      const dt = Math.max(0, now - previous) / 1000;
      previous = now;
      const delta = this.targetProgress - this.currentProgress;
      if (Math.abs(delta) < 0.0002) {
        this.currentProgress = this.targetProgress;
        this.notifyListeners();
        this.isLerping = false;
        return;
      }

      this.currentProgress += delta * (1 - Math.exp(-7.7 * dt));
      this.notifyListeners();
      requestAnimationFrame(loop);
    };

    requestAnimationFrame(loop);
  }

  public setTarget(val: number) {
    this.targetProgress = Math.min(1, Math.max(0, val));
    this.startLerpLoop();
  }

  public subscribe(listener: (progress: number) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners() {
    for (const listener of this.listeners) {
      listener(this.currentProgress);
    }
  }
}

export const scrollStore = new ScrollStore();
