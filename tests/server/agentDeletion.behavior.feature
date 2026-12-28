@behavior
Feature: Agent deletion

  @backend
  Scenario: Deleting an active bot cancels its queue but retains history and unrelated bots
    When I delete a bot with active and queued work
    Then deleting an active bot cancels its queue but retains history and unrelated bots

  @backend
  Scenario: Bot deletion disables owned schedules and webhook capabilities across restart
    When I restart after deleting a bot with schedules and webhooks
    Then bot deletion disables owned schedules and webhook capabilities across restart

  @channel
  Scenario: Telegram bot deletion revokes a held reply and survives restart
    When I delete a Telegram bot during a held reply
    Then Telegram bot deletion revokes a held reply and survives restart
