@behavior @backend
Feature: Delegated bot execution

  Scenario: Messages wait for a busy recipient and execute in order without unsolicited replies
    When I send several messages to a busy bot
    Then messages wait for a busy recipient and execute in order without unsolicited replies

  Scenario: Restart keeps queued work behind uncertain admission until an explicit stop cancels it
    When I restart during uncertain message admission
    Then restart keeps queued work behind uncertain admission until an explicit stop cancels it
