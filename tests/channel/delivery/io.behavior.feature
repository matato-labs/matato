@behavior @channel
Feature: Telegram transport

  Scenario: Telegram splits a long Unicode reply in order on the original route
    When a bot replies with a long Unicode message
    Then Telegram splits a long Unicode reply in order on the original route

  Scenario: Telegram aborts actual sends on disconnect and shutdown without replaying uncertain parts
    When Telegram disconnects during a pending send
    Then Telegram aborts actual sends on disconnect and shutdown without replaying uncertain parts
