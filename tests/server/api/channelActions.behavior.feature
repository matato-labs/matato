@behavior @channel
Feature: Channel actions

  Scenario: Telegram tools use the active Pi credential and route, deduplicate sends, and reject forged access
    When a Telegram tool sends duplicate and forged requests
    Then Telegram tools use the active Pi credential and route, deduplicate sends, and reject forged access
