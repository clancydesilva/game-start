import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { ProjectItem, GridCell, TetrominoType } from '../../types';
import { PROJECTS, TETRIS_COLS, TETRIS_ROWS } from '../../utils/constants';
import { TetrisBlock } from './TetrisBlock';
import { NextPieceBox } from './NextPieceBox';
import { ProjectModal } from './ProjectModal';
import { sfx } from '../../utils/sfx';

interface LandedPiece {
  project: ProjectItem;
  cells: GridCell[];
  isDestroyed: boolean;
}

interface DropMove {
  type: TetrominoType;
  targetX: number;
  rotations?: number;
}

// Base tetromino shapes (relative coordinates)
const PIECE_SHAPES: Record<string, GridCell[]> = {
  // T-Piece (width 3, height 2)
  T: [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }],
  // O-Piece (2x2)
  O: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }],
  // Vertical L-Piece (width 2, height 3)
  L: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 }, { x: 1, y: 2 }],
  // S-Piece (width 3, height 2)
  S: [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }],
  // I-Piece (horizontal 4-bar)
  I: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }],
  // Z-Piece (width 3, height 2)
  Z: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 1 }],
  // J-Piece (width 2, height 3)
  J: [{ x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 2 }, { x: 1, y: 2 }]
};

// 4 curated, perfectly-fitting 7-piece sequences with plenty of T, L, J, I, and O blocks
const FITTING_PATTERNS: DropMove[][] = [
  // Pattern 1: T + L + O + I + J + T + I
  [
    { type: 'T', targetX: 1, rotations: 0 },
    { type: 'L', targetX: 4, rotations: 0 },
    { type: 'J', targetX: 0, rotations: 0 },
    { type: 'I', targetX: 1, rotations: 0 },
    { type: 'T', targetX: 3, rotations: 2 },
    { type: 'L', targetX: 0, rotations: 3 },
    { type: 'O', targetX: 4, rotations: 0 }
  ],
  // Pattern 2: L + T + J + I + T + L + O
  [
    { type: 'L', targetX: 0, rotations: 0 },
    { type: 'T', targetX: 1, rotations: 0 },
    { type: 'J', targetX: 4, rotations: 0 },
    { type: 'T', targetX: 1, rotations: 2 },
    { type: 'I', targetX: 0, rotations: 0 },
    { type: 'L', targetX: 3, rotations: 1 },
    { type: 'O', targetX: 4, rotations: 0 }
  ],
  // Pattern 3: T + J + L + T + I + L + J
  [
    { type: 'T', targetX: 0, rotations: 0 },
    { type: 'L', targetX: 3, rotations: 1 },
    { type: 'J', targetX: 3, rotations: 3 },
    { type: 'T', targetX: 0, rotations: 2 },
    { type: 'I', targetX: 2, rotations: 0 },
    { type: 'L', targetX: 0, rotations: 0 },
    { type: 'O', targetX: 4, rotations: 0 }
  ],
  // Pattern 4: J + T + L + O + T + I + L
  [
    { type: 'J', targetX: 4, rotations: 0 },
    { type: 'T', targetX: 1, rotations: 0 },
    { type: 'L', targetX: 0, rotations: 0 },
    { type: 'I', targetX: 2, rotations: 0 },
    { type: 'T', targetX: 0, rotations: 2 },
    { type: 'O', targetX: 4, rotations: 0 },
    { type: 'L', targetX: 1, rotations: 1 }
  ]
];

function generateRandomizedGame(): { projects: ProjectItem[]; targetColumns: number[] } {
  const pattern = FITTING_PATTERNS[Math.floor(Math.random() * FITTING_PATTERNS.length)];
  const shuffledProjects = [...PROJECTS].sort(() => Math.random() - 0.5);

  const projects = shuffledProjects.map((proj, idx) => {
    const move = pattern[idx % pattern.length];
    return {
      ...proj,
      type: move.type
    };
  });

  const targetColumns = shuffledProjects.map((_, idx) => pattern[idx % pattern.length].targetX);
  return { projects, targetColumns };
}

/**
 * Rotate a relative GridCell[] shape 90 degrees clockwise and normalize to (0,0) top-left
 */
function rotateShapeCW(shape: GridCell[]): GridCell[] {
  const maxY = Math.max(...shape.map((c) => c.y));
  const rotated = shape.map((c) => ({
    x: maxY - c.y,
    y: c.x
  }));
  const minX = Math.min(...rotated.map((c) => c.x));
  const minY = Math.min(...rotated.map((c) => c.y));
  return rotated.map((c) => ({
    x: c.x - minX,
    y: c.y - minY
  }));
}

/**
 * Check if a shape placed at (anchorX, anchorY) is valid inside the 6x8 matrix
 * and does not overlap any existing landed blocks.
 */
function isValidPosition(
  landed: LandedPiece[],
  shape: GridCell[],
  anchorX: number,
  anchorY: number
): boolean {
  for (const c of shape) {
    const cx = anchorX + c.x;
    const cy = anchorY + c.y;
    if (cx < 0 || cx >= TETRIS_COLS || cy < 0 || cy >= TETRIS_ROWS) {
      return false;
    }
    for (const p of landed) {
      if (!p.isDestroyed && p.cells.some((lc) => lc.x === cx && lc.y === cy)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Calculates the lowest valid landing row (landingY) for a piece
 */
function findLandingY(
  landed: LandedPiece[],
  pieceCells: GridCell[],
  anchorX: number,
  startY = 0
): number {
  let bestY = startY;
  for (let testY = startY; testY < TETRIS_ROWS; testY++) {
    if (isValidPosition(landed, pieceCells, anchorX, testY)) {
      bestY = testY;
    } else {
      break;
    }
  }
  return bestY;
}

function getDefaultSpawnX(shape: GridCell[]): number {
  const maxX = Math.max(...shape.map((c) => c.x), 0);
  const pieceWidth = maxX + 1;
  return Math.max(0, Math.floor((TETRIS_COLS - pieceWidth) / 2));
}

export const TetrisSection: React.FC = () => {
  const arenaGridRef = useRef<HTMLDivElement>(null);
  const gameViewRef = useRef<HTMLDivElement>(null);

  // Randomized fitting sequence generated on initial load or reset
  const [gameSetup, setGameSetup] = useState<{
    projects: ProjectItem[];
    targetColumns: number[];
  }>(() => generateRandomizedGame());

  // Active playable Tetris state
  const [currentProjectIndex, setCurrentProjectIndex] = useState<number>(0);
  const [pieceX, setPieceX] = useState<number>(() => {
    const firstType = gameSetup.projects[0]?.type || 'O';
    return getDefaultSpawnX(PIECE_SHAPES[firstType] || PIECE_SHAPES.O);
  });
  const [pieceY, setPieceY] = useState<number>(0);
  const [pieceShape, setPieceShape] = useState<GridCell[]>(() => {
    const firstType = gameSetup.projects[0]?.type || 'O';
    return PIECE_SHAPES[firstType] || PIECE_SHAPES.O;
  });

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isAutoCompleting, setIsAutoCompleting] = useState<boolean>(false);
  const [showInfo, setShowInfo] = useState<boolean>(false);

  const [landedPieces, setLandedPieces] = useState<LandedPiece[]>([]);
  const [clearedProjectIds, setClearedProjectIds] = useState<string[]>([]);
  const [clearingRowIndices, setClearingRowIndices] = useState<number[]>([]);
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);
  const [isGameOver, setIsGameOver] = useState<boolean>(false);
  const [simultaneousUnlockBanner, setSimultaneousUnlockBanner] = useState<string | null>(null);

  const autoCompleteTimersRef = useRef<number[]>([]);

  const sessionProjects = gameSetup.projects;
  const totalProjects = sessionProjects.length;
  const currentProject: ProjectItem | null =
    !isGameOver && currentProjectIndex < totalProjects
      ? sessionProjects[currentProjectIndex]
      : null;
  const nextProject: ProjectItem | null =
    !isGameOver && currentProjectIndex + 1 < totalProjects
      ? sessionProjects[currentProjectIndex + 1]
      : null;

  const clearAutoTimers = useCallback(() => {
    autoCompleteTimersRef.current.forEach((id) => window.clearTimeout(id));
    autoCompleteTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearAutoTimers();
  }, [clearAutoTimers]);

  // Gravity & Lock Delay refs (standard Tetris Guideline: ~500ms lock delay on ground contact,
  // resets when moving/rotating up to 15 times so pieces can tuck/spin into tight gaps,
  // and gravity timer never resets mid-air when rotating)
  const lockTimerRef = useRef<number | null>(null);
  const lockResetCountRef = useRef<number>(0);
  const MAX_LOCK_RESETS = 15;
  const LOCK_DELAY_MS = 500;

  const clearLockTimer = useCallback(() => {
    if (lockTimerRef.current !== null) {
      window.clearTimeout(lockTimerRef.current);
      lockTimerRef.current = null;
    }
  }, []);

  // Spawn helper for index
  const spawnPieceForIndex = useCallback(
    (nextIdx: number, projectsList: ProjectItem[]) => {
      clearLockTimer();
      lockResetCountRef.current = 0;
      if (nextIdx >= projectsList.length) {
        setIsGameOver(true);
        setIsPlaying(false);
        sfx.playLineClear();
        return;
      }
      const nextProj = projectsList[nextIdx];
      const nextBaseShape = PIECE_SHAPES[nextProj.type] || PIECE_SHAPES.O;
      const sx = getDefaultSpawnX(nextBaseShape);
      setCurrentProjectIndex(nextIdx);
      setPieceShape(nextBaseShape);
      setPieceX(sx);
      setPieceY(0);
    },
    [clearLockTimer]
  );

  // Lock the active piece at (lockX, lockY) with lockShape, check line clears & gravity
  const lockPieceAt = useCallback(
    (lockX: number, lockY: number, lockShape: GridCell[]) => {
      if (!currentProject || clearingRowIndices.length > 0) return;

      sfx.playDrop();
      const landedCells = lockShape.map((c) => ({
        x: lockX + c.x,
        y: lockY + c.y
      }));

      const newLandedPiece: LandedPiece = {
        project: currentProject,
        cells: landedCells,
        isDestroyed: false
      };

      const updatedLanded = [...landedPieces, newLandedPiece];
      setLandedPieces(updatedLanded);

      // Check for filled rows across all 6 columns
      const filledRowIndices: number[] = [];
      for (let r = 0; r < TETRIS_ROWS; r++) {
        const cellsInRow = updatedLanded.flatMap((p) =>
          p.isDestroyed ? [] : p.cells.filter((c) => c.y === r)
        );
        const uniqueCols = new Set(cellsInRow.map((c) => c.x));
        if (uniqueCols.size >= TETRIS_COLS) {
          filledRowIndices.push(r);
        }
      }

      const nextIndex = currentProjectIndex + 1;

      if (filledRowIndices.length > 0) {
        setClearingRowIndices(filledRowIndices);
        sfx.playLineClear();

        const newlyUnlockedProjects = updatedLanded
          .filter((p) => p.cells.some((c) => filledRowIndices.includes(c.y)))
          .map((p) => p.project.id);

        const uniqueNewlyUnlocked = [
          ...new Set(newlyUnlockedProjects.filter((id) => !clearedProjectIds.includes(id)))
        ];

        if (uniqueNewlyUnlocked.length > 1) {
          setSimultaneousUnlockBanner(
            `★ MULTI-UNLOCK! ${uniqueNewlyUnlocked.length} PROJECTS UNLOCKED AT ONCE! ★`
          );
          window.setTimeout(() => setSimultaneousUnlockBanner(null), 3000);
        }

        window.setTimeout(() => {
          setLandedPieces((prev) =>
            prev
              .map((piece) => {
                const survivingCells = piece.cells.filter(
                  (c) => !filledRowIndices.includes(c.y)
                );
                const droppedCells = survivingCells.map((c) => {
                  const dropAmount = filledRowIndices.filter((ry) => ry > c.y).length;
                  return {
                    x: c.x,
                    y: c.y + dropAmount
                  };
                });
                return {
                  ...piece,
                  cells: droppedCells,
                  isDestroyed: droppedCells.length === 0
                };
              })
              .filter((p) => p.cells.length > 0)
          );

          sfx.playDrop();
          setClearedProjectIds((prev) => [
            ...new Set([...prev, ...newlyUnlockedProjects])
          ]);
          setClearingRowIndices([]);
          spawnPieceForIndex(nextIndex, sessionProjects);
        }, 450);
      } else {
        spawnPieceForIndex(nextIndex, sessionProjects);
      }
    },
    [
      currentProject,
      clearingRowIndices.length,
      landedPieces,
      currentProjectIndex,
      clearedProjectIds,
      spawnPieceForIndex,
      sessionProjects
    ]
  );

  // Latest state ref so fixed gravity interval and lock delay timer always read fresh state
  // without restarting the gravity interval on every move or rotation!
  const stateRef = useRef({
    currentProject,
    isGameOver,
    isPlaying,
    isAutoCompleting,
    clearingRowIndices,
    landedPieces,
    pieceShape,
    pieceX,
    pieceY,
    lockPieceAt
  });
  useEffect(() => {
    stateRef.current = {
      currentProject,
      isGameOver,
      isPlaying,
      isAutoCompleting,
      clearingRowIndices,
      landedPieces,
      pieceShape,
      pieceX,
      pieceY,
      lockPieceAt
    };
  });

  // Schedule or refresh the 500ms lock delay when a piece is resting on a surface
  const scheduleOrResetLockDelay = useCallback(
    (nextX: number, nextY: number, nextShape: GridCell[], isPlayerAction: boolean) => {
      const { landedPieces: landed } = stateRef.current;
      const canFallFurther = isValidPosition(landed, nextShape, nextX, nextY + 1);

      if (canFallFurther) {
        // Piece is airborne again (e.g. rotated or slid over an empty gap) -> cancel lock timer!
        clearLockTimer();
        return;
      }

      // Piece is resting on floor or stack
      if (isPlayerAction && lockTimerRef.current !== null) {
        if (lockResetCountRef.current < MAX_LOCK_RESETS) {
          lockResetCountRef.current += 1;
          clearLockTimer();
        } else {
          // Max lock resets reached -> lock immediately
          clearLockTimer();
          stateRef.current.lockPieceAt(nextX, nextY, nextShape);
          return;
        }
      }

      if (lockTimerRef.current === null) {
        lockTimerRef.current = window.setTimeout(() => {
          lockTimerRef.current = null;
          const st = stateRef.current;
          if (!st.currentProject || st.isGameOver || st.clearingRowIndices.length > 0) return;
          // Final check: if still resting on surface, lock it; otherwise let gravity continue
          if (!isValidPosition(st.landedPieces, st.pieceShape, st.pieceX, st.pieceY + 1)) {
            st.lockPieceAt(st.pieceX, st.pieceY, st.pieceShape);
          }
        }, LOCK_DELAY_MS);
      }
    },
    [clearLockTimer]
  );

  // Move piece down 1 cell (gravity tick or soft drop)
  const stepDown = useCallback(
    (isSoftDrop = false) => {
      const st = stateRef.current;
      if (!st.currentProject || st.isGameOver || st.clearingRowIndices.length > 0) return;

      if (isValidPosition(st.landedPieces, st.pieceShape, st.pieceX, st.pieceY + 1)) {
        const nextY = st.pieceY + 1;
        setPieceY(nextY);
        scheduleOrResetLockDelay(st.pieceX, nextY, st.pieceShape, false);
      } else if (isSoftDrop) {
        // Pressing Down Arrow while already touching the stack locks immediately
        clearLockTimer();
        st.lockPieceAt(st.pieceX, st.pieceY, st.pieceShape);
      } else {
        // Gravity tick hit stack -> start 500ms lock delay so player can still slide/rotate!
        scheduleOrResetLockDelay(st.pieceX, st.pieceY, st.pieceShape, false);
      }
    },
    [clearLockTimer, scheduleOrResetLockDelay]
  );

  // Move piece left or right
  const moveHorizontal = useCallback(
    (deltaX: number) => {
      const st = stateRef.current;
      if (!st.currentProject || st.isGameOver || st.clearingRowIndices.length > 0) return;
      const nextX = st.pieceX + deltaX;
      if (isValidPosition(st.landedPieces, st.pieceShape, nextX, st.pieceY)) {
        sfx.playBeep();
        setPieceX(nextX);
        scheduleOrResetLockDelay(nextX, st.pieceY, st.pieceShape, true);
      }
    },
    [scheduleOrResetLockDelay]
  );

  // Rotate piece 90 degrees clockwise (SRS-style 2D wall-kick & floor-kick table)
  // Tests 2D (dx, dy) kick offsets so rotating near blocks, walls, or the floor
  // smoothly kicks/tucks into place without resetting the gravity timer!
  const rotateClockwise = useCallback(() => {
    const st = stateRef.current;
    if (!st.currentProject || st.isGameOver || st.clearingRowIndices.length > 0) return;
    const rotated = rotateShapeCW(st.pieceShape);

    // 2D SRS-inspired kick table: (dx, dy)
    // Includes horizontal kicks, floor kicks (dy: -1, -2), and tuck kicks (dy: +1)
    const kickOffsets: [number, number][] = [
      [0, 0],
      [-1, 0],
      [1, 0],
      [0, -1],
      [-1, -1],
      [1, -1],
      [0, 1],
      [-1, 1],
      [1, 1],
      [-2, 0],
      [2, 0],
      [0, -2]
    ];

    for (const [dx, dy] of kickOffsets) {
      const testX = st.pieceX + dx;
      const testY = st.pieceY + dy;
      if (isValidPosition(st.landedPieces, rotated, testX, testY)) {
        sfx.playRotate();
        setPieceShape(rotated);
        setPieceX(testX);
        setPieceY(testY);
        scheduleOrResetLockDelay(testX, testY, rotated, true);
        return;
      }
    }
  }, [scheduleOrResetLockDelay]);

  // Fixed Gravity interval when PLAY is active:
  // Depends ONLY on play state (not pieceShape/pieceX/pieceY), so rotating or moving
  // never resets the gravity clock—blocks keep falling smoothly while rotating!
  useEffect(() => {
    if (!isPlaying || isGameOver || isAutoCompleting || clearingRowIndices.length > 0) {
      clearLockTimer();
      return;
    }
    const timer = window.setInterval(() => {
      stepDown(false);
    }, 550);
    return () => window.clearInterval(timer);
  }, [isPlaying, isGameOver, isAutoCompleting, clearingRowIndices.length, stepDown, clearLockTimer]);

  // Keyboard listener when PLAY is active:
  // ArrowLeft / ArrowRight / ArrowDown to move block, ArrowUp to rotate 90° CW, Space to pause (and unlock scrolling)
  useEffect(() => {
    if (!isPlaying || isGameOver || isAutoCompleting) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveHorizontal(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveHorizontal(1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        stepDown(true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        rotateClockwise();
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        sfx.playBeep();
        setIsPlaying(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, isGameOver, isAutoCompleting, moveHorizontal, stepDown, rotateClockwise]);

  // Close Info modal on Escape key
  useEffect(() => {
    if (!showInfo) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sfx.playBeep();
        setShowInfo(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showInfo]);

  // Lock the viewport to the 2-column game arena while actively playing or auto-completing
  // Uses wheel/touchmove interception instead of body overflow:hidden so smooth auto-scroll isn't cancelled
  const isScreenLocked = (isPlaying || isAutoCompleting) && !isGameOver;

  const snapToArena = useCallback(() => {
    const arenaEl = arenaGridRef.current;
    if (arenaEl) {
      const rect = arenaEl.getBoundingClientRect();
      const targetTop = Math.max(0, window.scrollY + rect.top - 16);
      window.scrollTo({ top: targetTop, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    if (!isScreenLocked) return;

    snapToArena();

    // Prevent mouse wheel or trackpad from scrolling the main page while playing,
    // while still allowing independent scrolling inside .project-queue-list
    const handleWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      const scrollableList = target?.closest('.project-queue-list') as HTMLElement | null;
      if (scrollableList) {
        const atTop = scrollableList.scrollTop <= 0 && e.deltaY < 0;
        const atBottom =
          scrollableList.scrollTop + scrollableList.clientHeight >=
          scrollableList.scrollHeight - 1 && e.deltaY > 0;
        if (!atTop && !atBottom) {
          return; // allow normal scroll inside the right-hand projects list
        }
      }
      e.preventDefault();
    };

    const handleTouchMove = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.project-queue-list')) return;
      e.preventDefault();
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });

    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchmove', handleTouchMove);
    };
  }, [isScreenLocked, snapToArena]);

  // Reset game with a fresh randomized fitting pattern
  const handleResetGame = useCallback(() => {
    clearAutoTimers();
    clearLockTimer();
    lockResetCountRef.current = 0;
    sfx.playBeep();
    const fresh = generateRandomizedGame();
    const firstType = fresh.projects[0]?.type || 'O';
    const firstShape = PIECE_SHAPES[firstType] || PIECE_SHAPES.O;

    setGameSetup(fresh);
    setCurrentProjectIndex(0);
    setPieceShape(firstShape);
    setPieceX(getDefaultSpawnX(firstShape));
    setPieceY(0);
    setLandedPieces([]);
    setClearedProjectIds([]);
    setClearingRowIndices([]);
    setIsGameOver(false);
    setIsPlaying(false);
    setIsAutoCompleting(false);
    setSimultaneousUnlockBanner(null);
  }, [clearAutoTimers, clearLockTimer]);

  // Toggle Play / Pause
  const handleTogglePlay = () => {
    if (isAutoCompleting) return;
    sfx.playBeep();
    if (isGameOver) {
      handleResetGame();
      setIsPlaying(true);
      snapToArena();
    } else {
      const nextPlaying = !isPlaying;
      setIsPlaying(nextPlaying);
      if (nextPlaying) snapToArena();
    }
  };

  // Auto-Complete: places all blocks in the most optimal way to unlock projects
  const handleAutoComplete = () => {
    clearAutoTimers();
    sfx.playCoin();
    setIsPlaying(false);
    setIsAutoCompleting(true);
    snapToArena();

    // Optimal fitting sequence using T, L, J, I, O with rotations
    const optimalMoves: DropMove[] = [
      { type: 'T', targetX: 0, rotations: 0 },
      { type: 'L', targetX: 3, rotations: 1 },
      { type: 'J', targetX: 3, rotations: 3 },
      { type: 'T', targetX: 0, rotations: 2 },
      { type: 'I', targetX: 0, rotations: 0 },
      { type: 'O', targetX: 4, rotations: 0 },
      { type: 'L', targetX: 2, rotations: 1 }
    ];

    const projectsList = gameSetup.projects.map((p, idx) => ({
      ...p,
      type: optimalMoves[idx % optimalMoves.length].type
    }));
    const targetCols = projectsList.map(
      (_, idx) => optimalMoves[idx % optimalMoves.length].targetX
    );

    setGameSetup({ projects: projectsList, targetColumns: targetCols });
    setLandedPieces([]);
    setClearedProjectIds([]);
    setClearingRowIndices([]);
    setIsGameOver(false);

    let simLanded: LandedPiece[] = [];
    let simUnlocked: string[] = [];

    projectsList.forEach((proj, idx) => {
      const move = optimalMoves[idx % optimalMoves.length];
      let shape = PIECE_SHAPES[proj.type] || PIECE_SHAPES.O;
      const rotCount = move.rotations || 0;
      for (let r = 0; r < rotCount; r++) {
        shape = rotateShapeCW(shape);
      }
      const tx = move.targetX;

      // Step A: Show piece positioned at top of target column
      const t1 = window.setTimeout(() => {
        setCurrentProjectIndex(idx);
        setPieceShape(shape);
        setPieceX(tx);
        setPieceY(0);
        sfx.playRotate();
      }, idx * 420);
      autoCompleteTimersRef.current.push(t1);

      // Step B: Drop piece to optimal landing row and clear any full rows
      const t2 = window.setTimeout(() => {
        const ly = findLandingY(simLanded, shape, tx, 0);
        const landedCells = shape.map((c) => ({ x: tx + c.x, y: ly + c.y }));

        simLanded = [
          ...simLanded,
          { project: proj, cells: landedCells, isDestroyed: false }
        ];

        // Check filled rows
        const filledRows: number[] = [];
        for (let r = 0; r < TETRIS_ROWS; r++) {
          const cellsInRow = simLanded.flatMap((p) =>
            p.isDestroyed ? [] : p.cells.filter((c) => c.y === r)
          );
          const uniqueCols = new Set(cellsInRow.map((c) => c.x));
          if (uniqueCols.size >= TETRIS_COLS) {
            filledRows.push(r);
          }
        }

        if (filledRows.length > 0) {
          sfx.playLineClear();
          const newlyUnlocked = simLanded
            .filter((p) => p.cells.some((c) => filledRows.includes(c.y)))
            .map((p) => p.project.id);

          simUnlocked = [...new Set([...simUnlocked, ...newlyUnlocked])];

          simLanded = simLanded
            .map((piece) => {
              const surviving = piece.cells.filter((c) => !filledRows.includes(c.y));
              const dropped = surviving.map((c) => ({
                x: c.x,
                y: c.y + filledRows.filter((ry) => ry > c.y).length
              }));
              return {
                ...piece,
                cells: dropped,
                isDestroyed: dropped.length === 0
              };
            })
            .filter((p) => p.cells.length > 0);

          setClearedProjectIds([...simUnlocked]);
        } else {
          sfx.playDrop();
        }

        setLandedPieces([...simLanded]);

        if (idx === projectsList.length - 1) {
          // Ensure every project is unlocked at completion of optimal run
          setClearedProjectIds(projectsList.map((p) => p.id));
          setIsGameOver(true);
          setIsAutoCompleting(false);
          setSimultaneousUnlockBanner('★ AUTO-COMPLETE: ALL 7 PROJECTS OPTIMALLY UNLOCKED! ★');
          window.setTimeout(() => setSimultaneousUnlockBanner(null), 3500);
        }
      }, idx * 420 + 220);
      autoCompleteTimersRef.current.push(t2);
    });
  };

  // Active falling piece cells
  const activeCells: GridCell[] =
    currentProject && !isGameOver
      ? pieceShape.map((c) => ({ x: pieceX + c.x, y: pieceY + c.y }))
      : [];

  // Build 6x8 matrix
  const gridMatrix: {
    project: ProjectItem | null;
    isLanded: boolean;
    isFalling: boolean;
    isClearedRow: boolean;
  }[][] = Array.from({ length: TETRIS_ROWS }, (_, y) =>
    Array.from({ length: TETRIS_COLS }, (_, x) => {
      const isClearedRow = clearingRowIndices.includes(y);

      const isActive = activeCells.some((c) => c.x === x && c.y === y);
      if (isActive && currentProject) {
        return {
          project: currentProject,
          isLanded: false,
          isFalling: true,
          isClearedRow
        };
      }

      for (const landed of landedPieces) {
        if (!landed.isDestroyed && landed.cells.some((c) => c.x === x && c.y === y)) {
          return {
            project: landed.project,
            isLanded: true,
            isFalling: false,
            isClearedRow
          };
        }
      }

      return {
        project: null,
        isLanded: false,
        isFalling: false,
        isClearedRow
      };
    })
  );

  return (
    <div className="tetris-arcade-layout-wrapper" id="projects-arcade">
      {/* Top Arcade HUD Header */}
      <div className="arcade-cabinet-header">
        <div className="arcade-title-box">
          <h2 className="arcade-main-title">
            <span className="title-tetris">TETRIS</span> REPOSITORY ENGINE
          </h2>
          <p className="arcade-instruction">
            REAL TETRIS GRAVITY: CLEARED LINES DESTROY BLOCKS • FLOATING BLOCKS FALL TO BOTTOM & STACK
          </p>
        </div>
      </div>

      {simultaneousUnlockBanner && (
        <div className="arcade-controls-bar">
          <div className="simultaneous-unlock-banner">
            <span>{simultaneousUnlockBanner}</span>
          </div>
        </div>
      )}

      {/* 2-Column Arena Grid */}
      <div ref={arenaGridRef} className="arcade-arena-grid">
        {/* Left Column: Game Controls, Next Piece, and Tetris Matrix */}
        <div ref={gameViewRef} className="arcade-board-column scroll-zone-game">
          {/* Replaced Red Area: Play, Auto-Complete, Reset, and Info Controls */}
          <div className="board-controls-toolbar">
            <button
              type="button"
              className={`retro-btn btn-xs ${isPlaying ? 'btn-active' : 'btn-primary'}`}
              onClick={handleTogglePlay}
              disabled={isAutoCompleting}
            >
              <span>{isPlaying ? '[||] PAUSE' : '[▶] PLAY'}</span>
            </button>

            <button
              type="button"
              className="retro-btn btn-xs"
              onClick={handleAutoComplete}
              disabled={isAutoCompleting}
              title="Automatically place all blocks in optimal order to unlock projects"
            >
              <span>[★] AUTO</span>
            </button>

            <button
              type="button"
              className="retro-btn btn-xs btn-outline"
              onClick={handleResetGame}
              title="Reset board with new randomized blocks"
            >
              <span>[R] RESET</span>
            </button>

            <button
              type="button"
              className={`retro-btn btn-xs ${showInfo ? 'btn-active' : 'btn-outline'}`}
              onClick={() => {
                sfx.playBeep();
                setShowInfo(true);
              }}
              title="Controls & Game Info"
            >
              <span>[?] INFO</span>
            </button>
          </div>

          {/* NEXT PIECE PREVIEW BOX (Moved above board so no scrolling needed) */}
          <NextPieceBox nextProject={nextProject} />

          <div className="tetris-board-frame">
            <div className="board-top-marquee">
              <span>● 6-COLUMN PURE SQUARE MATRIX ●</span>
            </div>

            <div className="tetris-grid-container">
              {/* Matrix Columns 01 - 06 */}
              <div className="grid-col-headers">
                {Array.from({ length: TETRIS_COLS }).map((_, c) => (
                  <div key={c} className="col-header-cell">
                    0{c + 1}
                  </div>
                ))}
              </div>

              {/* Pure Square Matrix Grid */}
              <div className="grid-matrix-body square-cells">
                {gridMatrix.map((row, y) => (
                  <div key={y} className="grid-matrix-row">
                    {row.map((cell, x) => {
                      return (
                        <div
                          key={x}
                          className={`grid-cell-slot ${cell.project ? 'has-piece is-clickable' : ''} ${cell.isLanded ? 'cell-landed' : ''
                            } ${cell.isFalling ? 'cell-falling' : ''} ${cell.isClearedRow ? 'row-clearing-flash' : ''
                            }`}
                          onClick={() => {
                            if (cell.project) {
                              setSelectedProject(cell.project);
                            }
                          }}
                          title={
                            cell.project
                              ? `${cell.project.title} (Click block to open project info)`
                              : undefined
                          }
                        >
                          {cell.project ? (
                            <TetrisBlock
                              color={cell.project.color}
                              size="100%"
                              isGhost={cell.isFalling && !isPlaying}
                              label={cell.project.title.slice(0, 3)}
                            />
                          ) : (
                            <div className="empty-cell-dot" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <div className="board-sub-note">
              <span>★ CLICK ANY BLOCK ON BOARD TO INSPECT PROJECT ★</span>
            </div>
          </div>
        </div>

        {/* Right Column (Projects List with independent scroll) */}
        <div className="arcade-queue-sidebar scroll-zone-projects">
          <div className="scroll-zone-badge projects-zone">
            <span>PLAY TETRIS TO UNLOCK PROJECT INFO</span>
          </div>

          <div className="queue-header">
            <div>
              <span className="queue-title">CLEARED REPOSITORIES</span>
              <p className="queue-sub">
                DESTROYED ROWS COLLAPSE FLOATING BLOCKS & UNLOCK NORMAL PROJECT SECTIONS
              </p>
            </div>
            <span className="unlocked-counter-badge">
              {clearedProjectIds.length} / {totalProjects} UNLOCKED
            </span>
          </div>

          {/* Independent scroll container for projects */}
          <div className="project-queue-list custom-scrollbar">
            {sessionProjects.map((project) => {
              const isCleared = clearedProjectIds.includes(project.id);
              const isLandedOnBoard = landedPieces.some(
                (p) => p.project.id === project.id && !p.isDestroyed
              );
              const isCurrentlyFalling = currentProject?.id === project.id;

              return (
                <div
                  key={project.id}
                  className={`project-normal-div ${isCleared ? 'is-unlocked-div' : 'is-pending-div'
                    }`}
                  style={{ borderLeftColor: project.color }}
                >
                  {/* Div Header */}
                  <div className="pnd-header">
                    <div className="pnd-title-group">
                      <span className="pnd-pill" style={{ backgroundColor: project.color }}>
                        {project.type}-PIECE
                      </span>
                      <h4 className="pnd-title" style={{ color: project.color }}>
                        {project.title}
                      </h4>
                    </div>

                    <div className="pnd-status-badge">
                      {isCleared ? (
                        <span className="badge-cleared">★ UNLOCKED ★</span>
                      ) : isLandedOnBoard ? (
                        <span className="badge-board">ON BOARD (CLICK BLOCK)</span>
                      ) : isCurrentlyFalling ? (
                        <span className="badge-falling">{isPlaying ? 'FALLING...' : 'READY (CLICK BLOCK)'}</span>
                      ) : (
                        <span className="badge-locked">[LOCKED] IN QUEUE</span>
                      )}
                    </div>
                  </div>

                  {/* Div Body: Description and Details */}
                  {isCleared ? (
                    <div className="pnd-unlocked-body">
                      <p className="pnd-tagline">{project.tagline}</p>
                      <p className="pnd-desc">{project.description}</p>

                      <div className="pnd-tags-row">
                        {project.tags.map((t, ti) => (
                          <span key={ti} className="mini-tag">
                            #{t}
                          </span>
                        ))}
                      </div>

                      <div className="pnd-actions-row">
                        <a
                          href={project.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="retro-btn btn-xs btn-primary"
                          onClick={() => sfx.playCoin()}
                        >
                          <span>GITHUB REPO</span> ↗
                        </a>
                        {project.liveUrl && project.liveUrl !== project.githubUrl && (
                          <a
                            href={project.liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="retro-btn btn-xs btn-active"
                            onClick={() => sfx.playCoin()}
                          >
                            <span>LIVE DEMO</span> [▶]
                          </a>
                        )}
                        <button
                          type="button"
                          className="retro-btn btn-xs btn-outline"
                          onClick={() => setSelectedProject(project)}
                        >
                          <span>INSPECT [+]</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pnd-locked-body">
                      <p className="pnd-tagline">{project.tagline}</p>
                      <div className="pnd-lock-notice">
                        {isLandedOnBoard || isCurrentlyFalling ? (
                          <span className="notice-board">
                            ▶ Block on matrix! Click directly on block to inspect.
                          </span>
                        ) : (
                          <span className="notice-queue">
                            ▶ Destroy row to collapse blocks & unlock full details here.
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Project Detail Modal */}
      <ProjectModal
        project={selectedProject}
        onClose={() => setSelectedProject(null)}
      />

      {/* Controls & Info Popup Modal (Same Window Popup Style as Project Descriptions) */}
      {showInfo && (
        <div
          className="retro-modal-backdrop"
          onClick={() => {
            sfx.playBeep();
            setShowInfo(false);
          }}
        >
          <div
            className="retro-modal-window"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="info-modal-title"
          >
            <div className="retro-modal-header" style={{ borderColor: 'var(--border-glow)' }}>
              <div className="modal-header-left">
                <span className="modal-status-dot" style={{ backgroundColor: 'var(--tetris-cyan)' }} />
                <span className="modal-header-title">TETRIS_MANUAL.EXE</span>
              </div>
              <button
                type="button"
                className="retro-modal-close-btn"
                onClick={() => {
                  sfx.playBeep();
                  setShowInfo(false);
                }}
                aria-label="Close"
              >
                [X]
              </button>
            </div>

            <div className="retro-modal-body">
              <div className="modal-title-col">
                <h2 id="info-modal-title" className="modal-project-title" style={{ color: 'var(--text-bright)' }}>
                  HOW TO PLAY &amp; INSPECT PROJECTS
                </h2>
                <p className="modal-tagline">
                  CONTROLS &amp; SHORTCUTS
                </p>
              </div>

              <div className="modal-divider" />

              <div className="modal-description-section">
                <h4 className="modal-subheading">KEYBOARD CONTROLS (WHILE PLAYING):</h4>
                <ul className="board-info-list" style={{ fontSize: '10px', lineHeight: 1.8 }}>
                  <li>- <strong>[LEFT / RIGHT / DOWN ARROWS]</strong>: Move falling block left, right, or down.</li>
                  <li>- <strong>[UP ARROW]</strong>: Rotate falling block 90 deg clockwise.</li>
                  <li>- <strong>[SPACEBAR]</strong>: Pause the game (and unlock page scrolling).</li>
                </ul>
              </div>

              <div className="modal-description-section">
                <h4 className="modal-subheading">UNLOCKING &amp; INSPECTING PROJECTS:</h4>
                <ul className="board-info-list" style={{ fontSize: '10px', lineHeight: 1.8 }}>
                  <li>- <strong>[CLICK ANY BLOCK ON BOARD]</strong>: Any incomplete or un-cleared block on the matrix can be clicked directly at any time to open its project info!</li>
                  <li>- <strong>[LINE CLEARS]</strong>: Filling a 6-column row destroys those blocks, triggers gravity collapse, and permanently unlocks the full project card in the right-hand directory.</li>
                  <li>- <strong>[[★] AUTO]</strong>: Automatically places all blocks in optimal order to unlock all projects.</li>
                </ul>
              </div>

              <div className="modal-actions-row">
                <button
                  type="button"
                  className="retro-btn btn-primary"
                  onClick={() => {
                    sfx.playBeep();
                    setShowInfo(false);
                  }}
                >
                  RETURN TO BOARD
                </button>
              </div>
            </div>

            <div className="retro-modal-footer">
              <span>PRESS [ESC] TO CLOSE</span>
              <span>SYSTEM MANUAL V1.0</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
