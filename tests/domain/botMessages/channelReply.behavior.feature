@behavior @channel
Feature: Channel reply

  Scenario: Telegram delegated results return to the original route after another conversation uses the bot
    When a delegated Telegram answer arrives after a route change
    Then Telegram delegated results return to the original route after another conversation uses the bot
