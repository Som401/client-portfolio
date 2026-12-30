/**
 * Optional parts of the app. Set one to false to remove it from the interface
 * and stop its background work; nothing else has to change.
 */
export const FEATURES = {
  /** Lock screen with a password. */
  password: true,
  /** Offer to merge a received client whose phone number already exists. */
  duplicateMerge: true,
  /** Daily copy to a USB drive, and restore. */
  usbBackup: true,
  /** Import a file saved by the phone when the Wi-Fi is down. */
  usbImport: true
}
