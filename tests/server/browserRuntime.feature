Feature: A Pi runtime owns its browser across turns
  Scenario: Stopping Pi first disconnects viewers and waits for browser cleanup
    Given a Pi worker with a running browser and a viewer admission
    When the worker starts stopping
    Then the browser immediately ends and rejects the viewer admission
    And Pi waits for browser cleanup before stopping

  Scenario: Browser cleanup fails
    Given a Pi worker with a running browser and a viewer admission
    When the browser fails to close during worker shutdown
    Then Pi still stops and reports uncertain cleanup
    And application shutdown retries cleanup and reports the failure on worker exit

  Scenario: Turn credentials rotate and the old worker exits after replacement
    Given a Pi worker with a running browser and a viewer admission
    When the worker changes turn credentials
    Then only the new turn can use the same browser and the viewer admission survives
    When the worker fails
    Then its browser ends
    When a replacement starts before the failed worker exits
    Then only the replacement's own exit ends its browser

  Scenario: A turn loses access during browser startup
    Given a click waiting for browser startup
    When the worker changes turn credentials
    And browser startup finishes
    Then the old click is rejected and the new turn can inspect the same browser

  Scenario: Revoking the browser does not stop Pi
    Given a Pi worker whose browser was revoked
    When Pi advances to the next turn
    Then ordinary commands succeed without restoring browser access

  Scenario: Pi runs without browser support
    Given a Pi worker without a browser owner
    When Pi advances to the next turn
    Then Pi updates its credentials and handles commands without a browser generation
