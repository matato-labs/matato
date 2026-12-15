@managedBrowserAdapter
Feature: Managed browser startup and cleanup
  Scenario: Browser controls must initialize before use
    Given a sandbox with no browser connection
    When the managed browser starts
    Then startup reports incompatible browser controls
    And the managed browser closes the sandbox

  Scenario: Failed launcher cleanup retains capacity until shutdown succeeds
    Given three tracked browser sessions whose launches fail without confirmed cleanup
    When each session requests its browser tabs
    Then the first two sessions report unavailable browsers
    And the third session reports exhausted browser capacity
    When the browser service shuts down without confirmed cleanup
    Then shutdown reports a cleanup failure
    And both failed browser sessions are "uncertain"
    When cleanup is confirmed and the browser service shuts down again
    Then both failed browser sessions are "ended"
