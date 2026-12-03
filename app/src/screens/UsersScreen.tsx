import { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { approverFor, type TokenClaims } from '@sabeel/shared';
import type { RootStackParamList } from '../nav';
import { useUsers, type UserRow } from '../users';
import { setUserAccess } from '../access';
import { useEligibleApprovers } from '../waiting';
import {
  Button,
  Collapsible,
  Empty,
  ErrorText,
  FlagChip,
  RoleChip,
  Row,
  RowList,
  Screen,
  SectionTitle,
  Spinner,
} from '../components/ui';
import { getTheme } from '../theme';

const t = getTheme();

/** A person's role in words, for a screen reader. */
function roleWords(u: UserRow): string {
  return u.admin ? 'Admin' : u.role === 'manager' ? 'Manager' : 'Member';
}

/**
 * Everyone with an account. Accounts waiting for approval come first, with
 * Approve on the row for an admin; everyone else opens to their own page, where
 * their approver, role and access are set and their weeks are a tap away. The
 * role is a coloured chip, so the admins and managers stand out; so does
 * anyone whose weeks nobody may approve.
 */
export function UsersScreen({ selfUid, claims }: { selfUid: string; claims: TokenClaims }) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const rows = useUsers();
  const [error, setError] = useState<string | null>(null);
  const isAdmin = claims.admin === true;
  const nameOf = useMemo(() => new Map((rows ?? []).map((u) => [u.uid, u.displayName])), [rows]);
  // Known only once the server has said who may approve (useEligibleApprovers).
  const eligible = useEligibleApprovers();
  const byName = (a: UserRow, b: UserRow) => a.displayName.localeCompare(b.displayName);
  const pending = (rows ?? []).filter((u) => u.status === 'pending').sort(byName);
  const active = (rows ?? []).filter((u) => u.status === 'active').sort(byName);
  const disabled = (rows ?? []).filter((u) => u.status === 'disabled').sort(byName);

  const open = (u: UserRow) => nav.navigate('UserEdit', { uid: u.uid });
  // A screen reader hears what the row shows, then what a tap does.
  const person = (u: UserRow) => {
    const name = u.uid === selfUid ? `${u.displayName} (you)` : u.displayName;
    const active = u.status === 'active';
    const approver = u.approverUid ? (nameOf.get(u.approverUid) ?? 'a removed account') : 'none yet';
    // Nobody who may approve has their weeks: none chosen yet, or one who has since lost the role.
    const target = approverFor(u.uid, u);
    const unapproved = active && eligible !== undefined && (target === null || !eligible.has(target));
    const flags = [!active ? 'Disabled' : '', unapproved ? 'No approver' : ''].filter(Boolean);
    return (
      <Row
        key={u.uid}
        label={name}
        badges={
          <>
            <RoleChip admin={u.admin} role={u.role} />
            {flags.map((f) => (
              <FlagChip key={f} label={f} tone="fix" />
            ))}
          </>
        }
        detail={
          <>
            <Text style={styles.detail}>{u.email}</Text>
            {active ? <Text style={styles.detail}>Approver: {approver}</Text> : null}
          </>
        }
        accessibilityLabel={`${name}, ${u.email}, ${roleWords(u)}${flags.map((f) => `, ${f}`).join('')}${
          active ? `, approver: ${approver}` : ''
        }. Open their account.`}
        onPress={() => open(u)}
      />
    );
  };

  return (
    <Screen
      width="read"
      subtitle={isAdmin ? 'Open someone to set their approver, role and access.' : 'Open someone to set who approves their hours.'}
    >
      {pending.length > 0 ? (
        <>
          <SectionTitle>Waiting for approval ({pending.length})</SectionTitle>
          <RowList>
            {pending.map((u) => (
              <Row
                key={u.uid}
                label={u.displayName}
                badges={<FlagChip label="Waiting" tone="waiting" />}
                detail={u.email}
                actions={
                  isAdmin ? (
                    <Button
                      label="Approve"
                      onPress={() => {
                        setError(null);
                        return setUserAccess({ uid: u.uid, status: 'active' }).then(
                          () => undefined,
                          (e) => setError((e as Error).message),
                        );
                      }}
                    />
                  ) : null
                }
              />
            ))}
          </RowList>
          <ErrorText error={error} />
        </>
      ) : null}

      <SectionTitle>Everyone{rows ? ` (${active.length})` : ''}</SectionTitle>
      {rows === undefined ? (
        <Spinner label="Loading people…" />
      ) : active.length > 0 ? (
        <RowList>{active.map(person)}</RowList>
      ) : (
        <Empty>No one yet.</Empty>
      )}

      {disabled.length > 0 ? (
        <Collapsible title="Disabled" count={disabled.length}>
          <RowList>{disabled.map(person)}</RowList>
        </Collapsible>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  detail: { fontSize: 13, color: t.text.secondary },
});
