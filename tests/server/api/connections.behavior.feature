@behavior @channel
Feature: Connections

  Scenario: Telegram connections retain credentials, reconnect, and revoke them on deletion
    When I reconnect and remove a saved Telegram connection
    Then Telegram connections retain credentials, reconnect, and revoke them on deletion

  Scenario: Telegram rejects invalid allowlists and failed identity verification without opening a runtime
    When I submit invalid Telegram account details
    Then Telegram rejects invalid allowlists and failed identity verification without opening a runtime
