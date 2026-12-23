import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { accessCache, CacheLine, INITIAL_CACHE, splitAddress } from '../../engine/cacheModel';
import { isZoneActive } from '../../data/sceneZones';
import { audio } from '../../utils/audio';

interface CacheSectionProps {
  scrollProgress: number;
  isInspectorOpen?: boolean;
}

const LOOKUPS = [
  { label: '0x004010', address: 0x4010 },
  { label: '0x004024', address: 0x4024 },
  { label: '0x009838', address: 0x9838 },
  { label: '0x008010', address: 0x8010 }
];

const hex6 = (value: number) => '0x' + value.toString(16).toUpperCase().padStart(6, '0');

export const CacheSection: React.FC<CacheSectionProps> = ({ scrollProgress, isInspectorOpen = false }) => {
  // Mutually exclusive scene zone check: strictly active in CACHE zone (0.80 to 0.89)
  const isVisible = isZoneActive(scrollProgress, 'CACHE') && !isInspectorOpen;

  // The set and tag decide hit or miss; nothing here is scripted
  const [access, setAccess] = useState({ address: 0x4010, hit: true, evicted: false });
  const [cacheLines, setCacheLines] = useState<CacheLine[]>(INITIAL_CACHE);
  const [stats, setStats] = useState<{ hits: number; misses: number }>({ hits: 0, misses: 0 });

  const activeFlow = access.hit ? 'HIT' : 'MISS';
  const activeAddress = hex6(access.address);
  const { index: setIndex, offset: byteOffset, tag } = splitAddress(access.address);
  const addressDecomposition = {
    setIndex,
    byteOffset,
    tagHex: hex6(tag),
    tagBits: tag.toString(2).padStart(28, '0'),
    indexBits: setIndex.toString(2).padStart(2, '0'),
    offsetBits: byteOffset.toString(2).padStart(2, '0')
  };

  if (!isVisible) return null;

  const total = stats.hits + stats.misses;
  const hitRate = total === 0 ? '—' : `${Math.round((stats.hits / total) * 100)}%`;

  const lookup = (address: number) => {
    const result = accessCache(cacheLines, address);
    if (result.hit) audio.playCacheHit();
    else audio.playCacheMiss();
    setAccess({ address, hit: result.hit, evicted: result.evicted });
    setCacheLines(result.lines);
    setStats((prev) => ({
      hits: prev.hits + (result.hit ? 1 : 0),
      misses: prev.misses + (result.hit ? 0 : 1)
    }));
  };

  const resetCache = () => {
    audio.playClick();
    setCacheLines(INITIAL_CACHE);
    setStats({ hits: 0, misses: 0 });
    setAccess({ address: 0x4010, hit: true, evicted: false });
  };

  return (
    <aside
      className="tech-panel edu-panel-dock"
      style={{
        position: 'fixed',
        left: '28px',
        bottom: '24px',
        width: '560px',
        maxWidth: 'calc(100vw - 56px)',
        maxHeight: 'calc(100vh - 100px)',
        zIndex: 40,
        borderRadius: '4px',
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        borderLeft: '3px solid #ff6a00',
        animation: 'fadeIn 0.25s ease-out',
        overflowY: 'auto'
      }}
    >
      {/* 1. Header with Stats Counter */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
        <div>
          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '10px',
              letterSpacing: '0.14em',
              color: '#ff6a00',
              textTransform: 'uppercase'
            }}
          >
            MEMORY HIERARCHY & LATENCY BRIDGING
          </div>
          <h2
            style={{
              fontFamily: "'Space Grotesk', sans-serif",
              fontSize: '22px',
              fontWeight: 700,
              color: '#ffffff',
              marginTop: '1px'
            }}
          >
            L1 CACHE SUBSYSTEM
          </h2>
          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '11px',
              color: '#8b949e'
            }}
          >
            Organization: 4 Sets Direct-Mapped (4-Byte Line Size)
          </div>
        </div>

        {/* Live Hit-Rate Pill */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 10px',
            background: 'rgba(255, 106, 0, 0.1)',
            border: '1px solid rgba(255, 106, 0, 0.3)',
            borderRadius: '2px',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '11px'
          }}
        >
          <span style={{ color: '#8b949e' }}>HIT RATE:</span>
          <span style={{ color: '#ff6a00', fontWeight: 700 }}>{hitRate}</span>
          <span style={{ color: '#8b949e', fontSize: '10px' }}>({stats.hits}H / {stats.misses}M)</span>
        </div>
      </div>

      {/* 2. WHAT IS HAPPENING (Concise Explanation) */}
      <div
        style={{
          background: 'rgba(0, 0, 0, 0.35)',
          padding: '8px 10px',
          borderRadius: '3px',
          border: '1px solid rgba(255, 255, 255, 0.06)',
          display: 'flex',
          flexDirection: 'column',
          gap: '3px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '12px', fontWeight: 700, color: '#ffffff' }}>
            {activeFlow === 'HIT' ? 'L1 Cache Hit: 1-Cycle Fast Return' : 'L1 Cache Miss: Main Memory Refill Flow'}
          </span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#ff8533' }}>
            WHAT IS HAPPENING
          </span>
        </div>
        <p style={{ fontFamily: "'Inter', sans-serif", fontSize: '11px', color: '#cbd5e1', lineHeight: 1.45, margin: 0 }}>
          {activeFlow === 'HIT'
            ? `Set ${setIndex} holds a valid line whose tag matches ${addressDecomposition.tagHex}, so L1 returns the data in ~1.2 ns (1 clock cycle) without stalling the datapath.`
            : `Set ${setIndex} ${access.evicted ? 'held a different tag, so its old line was evicted' : 'was empty'}. The block came from main memory (~85 ns) and refilled the set. Look up the same address again and it will hit.`}
        </p>
      </div>

      {/* 3. VISUAL FLOW: Explanatory Memory-Access Diagram (SVG) */}
      <div
        style={{
          background: 'rgba(10, 13, 18, 0.85)',
          padding: '10px 12px',
          borderRadius: '3px',
          border: '1px solid rgba(255, 106, 0, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '10px',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#ff8533',
              fontWeight: 700
            }}
          >
            MEMORY-ACCESS FLOW PATH
          </span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: activeFlow === 'HIT' ? '#4ade80' : '#38bdf8' }}>
            {activeFlow === 'HIT' ? '● HIT ROUTE ACTIVE (~1.2 ns)' : '● MISS & REFILL ROUTE ACTIVE (~85 ns)'}
          </span>
        </div>

        {/* SVG Flow Diagram */}
        <div style={{ width: '100%', overflowX: 'auto', padding: '2px 0' }}>
          <svg viewBox="0 -14 425 96" style={{ width: '100%', minWidth: '380px', display: 'block' }}>
            {/* Box 1: CPU Core */}
            <rect x="10" y="16" width="65" height="34" rx="3" fill="#12161f" stroke="#38bdf8" strokeWidth="1.2" />
            <text x="42" y="36" textAnchor="middle" fill="#ffffff" fontFamily="'JetBrains Mono', monospace" fontSize="10px" fontWeight="600">CPU</text>

            {/* Path: CPU -> L1 */}
            <line x1="75" y1="33" x2="130" y2="33" stroke="#ff6a00" strokeWidth="1.8" />
            <polygon points="126,29 133,33 126,37" fill="#ff6a00" />
            <text x="102" y="27" textAnchor="middle" fill="#8b949e" fontFamily="'JetBrains Mono', monospace" fontSize="8px">REQ</text>

            {/* Box 2: L1 Cache Lookup */}
            <rect
              x="135"
              y="10"
              width="100"
              height="46"
              rx="3"
              fill={activeFlow === 'HIT' ? 'rgba(74, 222, 128, 0.15)' : 'rgba(239, 68, 68, 0.15)'}
              stroke={activeFlow === 'HIT' ? '#4ade80' : '#ef4444'}
              strokeWidth="1.5"
            />
            <text x="185" y="28" textAnchor="middle" fill="#ffffff" fontFamily="'Space Grotesk', sans-serif" fontSize="10px" fontWeight="700">L1 CACHE</text>
            <text
              x="185"
              y="44"
              textAnchor="middle"
              fill={activeFlow === 'HIT' ? '#4ade80' : '#f87171'}
              fontFamily="'JetBrains Mono', monospace"
              fontSize="9px"
              fontWeight="600"
            >
              {activeFlow === 'HIT' ? 'TAG MATCH [HIT]' : access.evicted ? 'TAG MISMATCH' : 'INVALID LINE'}
            </text>

            {/* If HIT: L1 Return Directly to CPU (top return loop) */}
            {activeFlow === 'HIT' && (
              <g>
                <path d="M 185 10 L 185 2 Q 185 0 183 0 L 44 0 Q 42 0 42 2 L 42 14" fill="none" stroke="#4ade80" strokeWidth="1.8" strokeDasharray="3,2" />
                <polygon points="39,12 42,16 45,12" fill="#4ade80" />
                <text x="113" y="-4" textAnchor="middle" fill="#4ade80" fontFamily="'JetBrains Mono', monospace" fontSize="8px" fontWeight="700">DATA RETURN (~1.2ns)</text>
              </g>
            )}

            {/* If MISS: L1 -> Slower DRAM Memory */}
            <line
              x1="235"
              y1="33"
              x2="310"
              y2="33"
              stroke={activeFlow === 'MISS' ? '#ef4444' : '#333b47'}
              strokeWidth={activeFlow === 'MISS' ? 1.8 : 1}
              strokeDasharray={activeFlow === 'MISS' ? '3,2' : 'none'}
            />
            {activeFlow === 'MISS' && <polygon points="306,29 313,33 306,37" fill="#ef4444" />}

            {/* Box 3: Main Memory DRAM */}
            <rect
              x="315"
              y="10"
              width="100"
              height="46"
              rx="3"
              fill={activeFlow === 'MISS' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(255, 255, 255, 0.02)'}
              stroke={activeFlow === 'MISS' ? '#38bdf8' : 'rgba(255, 255, 255, 0.1)'}
              strokeWidth={activeFlow === 'MISS' ? 1.5 : 1}
            />
            <text x="365" y="28" textAnchor="middle" fill="#ffffff" fontFamily="'Space Grotesk', sans-serif" fontSize="10px" fontWeight="700">MAIN MEMORY</text>
            <text x="365" y="44" textAnchor="middle" fill={activeFlow === 'MISS' ? '#38bdf8' : '#8b949e'} fontFamily="'JetBrains Mono', monospace" fontSize="9px">DRAM (~85ns)</text>

            {/* If MISS: DRAM Refill Loop -> L1 Set 2 */}
            {activeFlow === 'MISS' && (
              <g>
                <path d="M 365 56 L 365 63 Q 365 65 363 65 L 187 65 Q 185 65 185 63 L 185 56" fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeDasharray="3,2" />
                <polygon points="182,59 185,56 188,59" fill="#38bdf8" />
                <text x="275" y="77" textAnchor="middle" fill="#38bdf8" fontFamily="'JetBrains Mono', monospace" fontSize="8px" fontWeight="700">LINE REFILL INTO L1, THEN CPU</text>
              </g>
            )}

          </svg>
        </div>
      </div>

      {/* 4. INTERACTIVE ADDRESS BREAKDOWN (Live Mathematically Computed) */}
      <div
        style={{
          background: 'rgba(0, 0, 0, 0.4)',
          padding: '10px 12px',
          borderRadius: '3px',
          border: '1px solid rgba(255, 255, 255, 0.08)'
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '6px',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '11px'
          }}
        >
          <span style={{ color: '#8b949e' }}>
            ACTIVE ADDRESS: <strong style={{ color: '#ffffff' }}>{activeAddress}</strong>
          </span>
          <span style={{ color: '#ff6a00', fontSize: '10px' }}>
            32-BIT ADDRESS FIELDS
          </span>
        </div>

        {/* 32-bit Deconstructed Columns */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.4fr 1fr 1fr',
            gap: '4px',
            textAlign: 'center',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '11px'
          }}
        >
          {/* TAG [31:4] */}
          <div style={{ background: '#1c1f26', padding: '6px', borderRadius: '2px', border: '1px solid rgba(255, 106, 0, 0.2)' }}>
            <div style={{ color: '#ff6a00', fontWeight: 700, fontSize: '10px' }}>TAG [31:4] (28 BITS)</div>
            <div style={{ color: '#ffffff', fontWeight: 600, fontSize: '11px', marginTop: '1px' }}>{addressDecomposition.tagHex}</div>
            <div style={{ color: '#8b949e', fontSize: '10px', wordBreak: 'break-all', marginTop: '2px' }}>
              {addressDecomposition.tagBits.slice(0, 14)}...
            </div>
          </div>

          {/* SET INDEX [3:2] */}
          <div style={{ background: '#1c1f26', padding: '6px', borderRadius: '2px', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
            <div style={{ color: '#38bdf8', fontWeight: 700, fontSize: '10px' }}>SET INDEX [3:2]</div>
            <div style={{ color: '#38bdf8', fontWeight: 700, fontSize: '11px', marginTop: '1px' }}>
              Set {addressDecomposition.setIndex} ({addressDecomposition.indexBits})
            </div>
            <div style={{ color: '#8b949e', fontSize: '10px', marginTop: '2px' }}>
              2-bit index → 4 sets
            </div>
          </div>

          {/* BYTE OFFSET [1:0] */}
          <div style={{ background: '#1c1f26', padding: '6px', borderRadius: '2px', border: '1px solid rgba(229, 169, 60, 0.3)' }}>
            <div style={{ color: '#e5a93c', fontWeight: 700, fontSize: '10px' }}>OFFSET [1:0]</div>
            <div style={{ color: '#e5a93c', fontWeight: 700, fontSize: '11px', marginTop: '1px' }}>
              Byte {addressDecomposition.byteOffset} ({addressDecomposition.offsetBits})
            </div>
            <div style={{ color: '#8b949e', fontSize: '10px', marginTop: '2px' }}>
              4-byte block
            </div>
          </div>
        </div>

        {/* Educational Note */}
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#8b949e', marginTop: '4px' }}>
          * Model: 32-bit byte-addressable memory, 4-byte cache line block size, 4 single-line sets.
        </div>
      </div>

      {/* 5. HIT / MISS TEST CONTROLS */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e' }}>LOOK UP:</span>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {LOOKUPS.map(({ label, address }) => (
            <button
              key={address}
              onClick={() => lookup(address)}
              className={access.address === address ? 'btn-primary' : 'btn-secondary'}
              style={{ padding: '6px 10px', fontSize: '11px', textTransform: 'none' }}
              title={`Maps to set ${splitAddress(address).index}`}
            >
              {label} (S{splitAddress(address).index})
            </button>
          ))}
          <button onClick={resetCache} className="btn-secondary" style={{ padding: '6px 10px' }} title="Reset cache" aria-label="Reset cache">
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      {/* 6. CACHE-LINE MATRIX VISUALIZATION */}
      <div
        style={{
          background: 'rgba(0, 0, 0, 0.3)',
          borderRadius: '3px',
          border: '1px solid rgba(255, 255, 255, 0.06)',
          padding: '8px',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: '11px'
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '40px 52px 90px 1fr',
            color: '#8b949e',
            fontSize: '10px',
            paddingBottom: '5px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)'
          }}
        >
          <div>SET</div>
          <div>VALID</div>
          <div>CACHED TAG</div>
          <div>CACHED BLOCK DATA</div>
        </div>

        {[0, 1, 2, 3].map((setNum) => {
          const line = cacheLines[setNum];
          const isTargetSet = addressDecomposition.setIndex === setNum;
          const isHitMatch = activeFlow === 'HIT' && isTargetSet;
          const isMissRefill = activeFlow === 'MISS' && isTargetSet;

          return (
            <div
              key={setNum}
              style={{
                display: 'grid',
                gridTemplateColumns: '40px 52px 90px 1fr',
                padding: '5px 0',
                alignItems: 'center',
                background: isHitMatch
                  ? 'rgba(255, 106, 0, 0.14)'
                  : isMissRefill
                  ? 'rgba(56, 189, 248, 0.12)'
                  : 'transparent',
                borderLeft: isHitMatch
                  ? '2px solid #ff6a00'
                  : isMissRefill
                  ? '2px solid #38bdf8'
                  : '2px solid transparent',
                paddingLeft: '4px'
              }}
            >
              <div style={{ color: isTargetSet ? '#ff6a00' : '#8b949e', fontWeight: 700 }}>
                S{setNum}
              </div>
              <div>
                <span
                  style={{
                    padding: '1px 4px',
                    borderRadius: '2px',
                    fontSize: '10px',
                    fontWeight: 700,
                    background: line.valid ? 'rgba(34, 197, 94, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                    color: line.valid ? '#4ade80' : '#f87171'
                  }}
                >
                  {line.valid ? 'V=1' : 'V=0'}
                </span>
              </div>
              <div style={{ color: '#d0d7de', fontSize: '10px' }}>{line.valid ? hex6(line.tag) : '—'}</div>
              <div style={{ color: line.valid ? '#ffffff' : '#8b949e', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>{line.data}</span>
                {isHitMatch && <span style={{ color: '#ff6a00', fontSize: '10px', fontWeight: 700 }}>[HIT MATCH]</span>}
                {isMissRefill && <span style={{ color: '#38bdf8', fontSize: '10px', fontWeight: 700 }}>[REFILLED]</span>}
              </div>
            </div>
          );
        })}
      </div>

      {/* 7. CURRENT STATE & LATENCY COMPARISON */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '8px'
        }}
      >
        <div
          style={{
            padding: '8px 10px',
            background: 'rgba(255, 106, 0, 0.08)',
            border: '1px solid rgba(255, 106, 0, 0.25)',
            borderRadius: '2px',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '11px'
          }}
        >
          <div style={{ color: '#8b949e', fontSize: '10px' }}>L1 SRAM ACCESS LATENCY</div>
          <div style={{ color: '#ff6a00', fontWeight: 700, fontSize: '13px' }}>~1.2 ns (1 Clock Cycle)</div>
          <div style={{ color: '#8b949e', fontSize: '10px' }}>On-chip static 6T RAM cells</div>
        </div>

        <div
          style={{
            padding: '8px 10px',
            background: 'rgba(255, 255, 255, 0.02)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '2px',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '11px'
          }}
        >
          <div style={{ color: '#8b949e', fontSize: '10px' }}>MAIN DRAM LATENCY</div>
          <div style={{ color: '#f87171', fontWeight: 700, fontSize: '13px' }}>~85 ns (100+ Cycles)</div>
          <div style={{ color: '#8b949e', fontSize: '10px' }}>Off-chip bus capacitance & row buffer</div>
        </div>
      </div>
    </aside>
  );
};
