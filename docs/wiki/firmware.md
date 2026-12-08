# Firmware updates

Open a device's firmware indicator to review its update, or choose **Update devices…**
for the current filtered inventory. Stable releases are selected by default.
Select beta releases explicitly. Updates restart devices and can interrupt operation.

## What happens after confirmation

Shellyficator updates one device at a time. It checks the device identity and
offer, captures configuration, sends one command, and verifies the installed
version after restart before capturing again. Approved baselines stay in place.
Closing the browser leaves the batch running.

## Interpreting results

The installed version must match your selection. Shellyficator verifies the
version even if the command response is lost. A failed post-update capture is
reported separately from the installation result.

**Update not started** means the app stopped before sending an install command.
A later status report or update check clears this result when the device has
moved to another version or no longer offers the selected release.

If the app restarts after the command may have been sent, the result is
unconfirmed. Refresh the device before retrying. A successful status read
clears a failed or unconfirmed result when the device reports the requested
version and no remaining update step. Firmware commands
require explicit confirmation and there is no automatic rollback.
