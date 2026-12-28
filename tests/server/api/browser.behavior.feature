@behavior @backend
Feature: Browser API

  Scenario: Browser tools reject forged scope and invalid payloads without launching a browser
    When a browser tool receives forged scope and payloads
    Then browser tools reject forged scope and invalid payloads without launching a browser

  Scenario: Viewers cannot start browsers, require exact Origin, and admit only a first-message capability
    When a viewer attempts browser admission with different credentials
    Then viewers cannot start browsers, require exact Origin, and admit only a first-message capability

  Scenario: Scoped end rejects stale browser identities and both end and runtime stop revoke ownership
    When I end a browser session and stop its runtime
    Then scoped end rejects stale browser identities and both end and runtime stop revoke ownership
