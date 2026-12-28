@behavior @channel
Feature: Telegram recovery

  Scenario: Recovery cancels legacy preparation, ignores prepared input, and preserves history and files
    When a channel recovers legacy preparation records
    Then recovery cancels legacy preparation, ignores prepared input, and preserves history and files

  Scenario: Telegram disconnect revokes an in-flight reply before the same route reconnects
    When a Telegram route reconnects during delivery
    Then Telegram disconnect revokes an in-flight reply before the same route reconnects
