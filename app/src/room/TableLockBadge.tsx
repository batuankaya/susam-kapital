/**
 * Locked-table badge (#5). The veiled table art already exists; this draws only the
 * warm cream/copper badge on top: the existing dark-lined LockIcon, plus a one-line short
 * price on the next table. Tables further ahead get the same small circular lock only.
 * Purely visual: the parent Pressable owns the hit box, label and tableIndex.
 */

import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LockIcon } from '../components/Icons';
import { formatCurrency } from '../engine/format';
import { formatExactCurrency } from './touchGeometry';
import type { TableIndex } from './v3Contract';

export const TABLE_LOCK_BADGE_MAX_WIDTH = 96;

const BADGE_FILL = '#FFF3D6';
const BADGE_INK = '#351B19';
const BADGE_BORDER = '#E37932';

/**
 * Pure accessibility label builder for locked tables.
 * Next unlockable table carries exact currency cost and opens the Salon row.
 */
export function buildTableLockAccessibilityLabel(
  tableIndex: TableIndex,
  nextCost?: number,
): string {
  const n = tableIndex + 1;
  if (nextCost !== undefined) {
    return `Masa ${n}, kilitli, sıradaki masa, bedel ${formatExactCurrency(nextCost)}, Salon satırını açar`;
  }
  return `Masa ${n}, kilitli, önce önceki masayı aç`;
}

interface Props {
  /** Short price only for the next table; absent for tables further ahead. */
  nextCost?: number;
}

function TableLockBadgeImpl({ nextCost }: Props) {
  if (nextCost === undefined) {
    return (
      <View style={styles.smallLock} pointerEvents="none">
        <LockIcon size={12} color={BADGE_INK} />
      </View>
    );
  }
  return (
    <View style={styles.nextBadge} pointerEvents="none">
      <LockIcon size={12} color={BADGE_INK} />
      <Text
        style={styles.price}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.62}
        ellipsizeMode="tail"
        allowFontScaling={false}
      >
        {formatCurrency(nextCost)}
      </Text>
    </View>
  );
}

export const TableLockBadge = memo(TableLockBadgeImpl);

const rawStyles = {
  smallLock: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: BADGE_FILL,
    borderWidth: 1.5,
    borderColor: BADGE_BORDER,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  nextBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    maxWidth: TABLE_LOCK_BADGE_MAX_WIDTH,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 12,
    backgroundColor: BADGE_FILL,
    borderWidth: 1.5,
    borderColor: BADGE_BORDER,
  },
  price: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: '800' as const,
    color: BADGE_INK,
    fontVariant: ['tabular-nums' as const],
  },
};

const styles =
  typeof StyleSheet !== 'undefined' && typeof StyleSheet.create === 'function'
    ? StyleSheet.create(rawStyles)
    : rawStyles;
