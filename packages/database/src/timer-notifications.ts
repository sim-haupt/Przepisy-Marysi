import { type DatabaseClient, inTransaction } from "./transaction";

/*
 * What has to be sent to which browser, and when. A timer that ends is taken out of the table before
 * its message is sent, so two running copies of the API never send it twice.
 */

export interface PushKeys {
  publicKey: string;
  privateKey: string;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PlannedNotification {
  timerId: string;
  dueAt: Date;
  text: string;
  url: string;
}

/** The keys of this cookbook. The first call stores the ones that it makes. */
export async function getPushKeys(
  db: DatabaseClient,
  make: () => PushKeys,
): Promise<PushKeys> {
  const select = { publicKey: true, privateKey: true };
  const known = await db.pushKey.findUnique({ where: { id: 1 }, select });
  if (known) return known;
  // Another copy of the API can be faster. Its keys count.
  await db.pushKey.createMany({ data: { id: 1, ...make() }, skipDuplicates: true });
  return db.pushKey.findUniqueOrThrow({ where: { id: 1 }, select });
}

/** Replaces everything that is planned for this browser. */
export function planTimerNotifications(
  db: DatabaseClient,
  deviceId: string,
  { endpoint, p256dh, auth }: PushTarget,
  timers: PlannedNotification[],
  now = new Date(),
): Promise<void> {
  return inTransaction(db, async (tx) => {
    // This also locks the row, so requests of the same browser follow one another.
    const { id: subscriptionId } = await tx.pushSubscription.upsert({
      where: { endpoint },
      create: { deviceId, endpoint, p256dh, auth },
      update: { deviceId, p256dh, auth },
      select: { id: true },
    });
    await tx.timerNotification.deleteMany({
      where: {
        subscriptionId,
        // One that is due is just being sent, and the device no longer names it.
        OR: [
          { dueAt: { gt: now } },
          { timerId: { in: timers.map(({ timerId }) => timerId) } },
        ],
      },
    });
    await tx.timerNotification.createMany({
      data: timers.map((timer) => ({ ...timer, subscriptionId })),
    });
  });
}

/** When the next message has to be sent. */
export async function nextTimerNotificationAt(db: DatabaseClient): Promise<Date | null> {
  const next = await db.timerNotification.findFirst({
    orderBy: { dueAt: "asc" },
    select: { dueAt: true },
  });
  return next?.dueAt ?? null;
}

export interface DueNotification extends PlannedNotification {
  /** Null when the access of the device has ended. */
  target: PushTarget | null;
}

/** Takes one message that is due out of the table. */
export function takeDueTimerNotification(
  db: DatabaseClient,
  now = new Date(),
): Promise<DueNotification | null> {
  return inTransaction(db, async (tx) => {
    const [due] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM timer_notification WHERE due_at <= ${now.toISOString()}::timestamptz
      ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED`;
    if (!due) return null;
    const { timerId, dueAt, text, url, subscription } = await tx.timerNotification.delete(
      { where: { id: due.id }, include: { subscription: { include: { device: true } } } },
    );
    const { device, endpoint, p256dh, auth } = subscription;
    return {
      timerId,
      dueAt,
      text,
      url,
      target: device.revokedAt ? null : { endpoint, p256dh, auth },
    };
  });
}

/** For a browser that no longer accepts messages. */
export async function deletePushSubscription(
  db: DatabaseClient,
  endpoint: string,
): Promise<void> {
  await db.pushSubscription.deleteMany({ where: { endpoint } });
}
