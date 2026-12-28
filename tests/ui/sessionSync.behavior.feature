@behavior @dom @interaction
Feature: Session synchronization

  Scenario: Applies consecutive partial and completed messages once without fetching a snapshot
    When the socket delivers consecutive partial and completed messages
    Then Matato applies consecutive partial and completed messages once without fetching a snapshot

  Scenario: Coalesces sequence gaps and resync requests until a sufficiently new baseline arrives
    When sequence gaps arrive before a fresh baseline
    Then Matato coalesces sequence gaps and resync requests until a sufficiently new baseline arrives

  Scenario: Fences old sockets after reconnect and rejects overlapping or stale history before a valid retry
    When a session reconnects and receives stale history
    Then Matato fences old sockets after reconnect and rejects overlapping or stale history before a valid retry
