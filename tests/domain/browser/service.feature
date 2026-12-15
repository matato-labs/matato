@domainBrowserService
Feature: Share a session browser between the bot and its viewers

  Scenario: The first visible viewer controls the shared tab layout
    Given a running session browser with two viewers
    And the browser viewer has displayed the first frame
    When the viewers request different browser sizes
    Then the browser uses the first viewer's size and rejects clicks on the previous layout
    When the first browser viewer hides the panel
    Then the browser uses the remaining viewer's size

  Scenario: Dialog decisions outlive fresh pixels but only apply to the current dialog
    Given a running session browser with two viewers
    And the browser viewer has displayed the first frame
    When the browser opens a confirmation dialog
    Then the browser metadata and viewer state identify the confirmation
    When the displayed browser frame ages by 4000 milliseconds
    Then the browser rejects ordinary input, an observer decision and a forged browser ID
    When the viewer starts answering the first browser dialog
    Then the browser rejects a duplicate decision
    When the first browser decision completes
    Then the second dialog replaces the first and rejects the old decision
    When the viewer accepts the second browser dialog
    Then the browser has no current dialog
    When the viewer displays a fresh browser frame
    Then the old decision still fails and the browser remains available to the bot

  Scenario: Viewer input and bot work need no handoff
    Given a running session browser with one viewer
    And the browser viewer has displayed the first frame
    And a bot click is in progress in the session browser
    When the viewer types into the displayed browser frame
    Then the browser receives text while the bot is busy
    When the bot finishes its click and lists browser tools
    And the session browser viewer disconnects
    Then the browser releases inputs and the bot can still list tools

  Scenario: Only the latest displayed frame authorizes input and hiding stops only capture
    Given a running session browser with one viewer
    When the browser sends its first frame
    Then the browser rejects input before display
    When the viewer displays the first browser frame and receives a second
    Then the browser still accepts input for the first frame
    When the viewer displays the second browser frame
    Then the browser rejects the old frame, a different target and an invalid scale
    When the displayed browser frame ages by 3001 milliseconds
    Then the browser rejects expired input and has received text only once
    When the session browser viewer hides the browser
    Then browser capture stops without closing the browser
    When the session browser viewer shows the browser
    Then browser capture follows the bot tab
    When the session browser viewer disconnects
    Then browser capture stops and the browser remains available

  Scenario: Browser admissions are single use, scoped, expiring, bounded and generation specific
    Given a running session browser
    When a browser admission is issued for the session
    Then using it for another session fails and consumes the browser admission
    When a new browser admission ages by 30 seconds
    Then the session browser rejects the pending admission
    When two viewers join the session browser
    Then the session browser rejects a third viewer
    When a browser admission is issued for the session
    And the session browser generation changes
    Then the original browser viewer has disconnected
    And the session browser rejects the pending admission
    And the browser rejects the old bot generation
    When the new bot generation lists browser tools
    Then the old browser is closed and the new generation is watching

  Scenario: Viewer selection leaves the bot target unchanged and dropped frames grant no input
    Given a running session browser with one viewer
    When the browser viewer selects the popup
    Then only browser capture switches to the popup
    When the viewer displays one popup frame and drops the next
    Then the browser rejects display and input for the newer dropped frame

  Scenario: Closing a watched popup returns the viewer to the bot tab
    Given a running session browser with one viewer
    When the browser viewer selects the popup
    Then the browser viewer receives a popup frame
    When the watched browser popup closes
    Then the browser returns the connected viewer to the bot tab without bot work

  Scenario: Two isolated browsers can run but only one can launch at a time
    Given three browser sessions with the first launch blocked
    When the first two sessions request browsers
    Then browser capacity excludes the third session and only one launch has started
    When the first browser launch completes
    Then both sessions receive distinct browsers in request order
    When the first session releases its browser and the third retries
    Then the third session has a browser with no capacity error

  Scenario: Capture failure revokes access and hides page details
    Given a running session browser with one viewer
    And a browser admission is issued for the session
    When browser capture fails as the viewer hides the browser
    Then the browser reports a crash and disconnects the viewer
    And the session browser rejects the pending admission
    And the failed browser generation is unavailable without exposing page errors
    And shutdown closes the failed browser

  Scenario: Revocation unblocks bot work and removes retained page metadata
    Given a running session browser
    And the bot click can finish only when the browser closes
    And a bot click is in progress in the session browser
    When the session browser is revoked during the click
    Then the browser ends the click and clears its tabs

  Scenario: Revoking a queued browser launch does not block the earlier launch
    Given two browser sessions waiting on a blocked launch
    When the first two sessions request browsers
    And the second browser request is revoked before the first launch completes
    Then the first browser starts and the queued request fails without blocking revocation

  Scenario: Shutdown can retry unconfirmed cleanup after a failed browser launch
    Given a session whose browser launch and cleanup both fail
    When the bot requests the unavailable browser
    Then browser shutdown reports the unresolved cleanup
    When browser cleanup becomes possible
    Then browser shutdown succeeds on retry
