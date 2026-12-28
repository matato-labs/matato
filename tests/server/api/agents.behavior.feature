@behavior @backend
Feature: Bot management API

  Scenario: Bot edits, categories, and main-bot settings survive restart and reach Pi
    When I change bot settings and restart the backend
    Then bot edits, categories, and main-bot settings survive restart and reach Pi

  Scenario: Invalid bot and category changes leave the saved configuration unchanged
    When I submit invalid edits to bots and categories
    Then invalid bot and category changes leave the saved configuration unchanged
