@behavior @backend
Feature: Automation execution

  Scenario: A real cron event runs with automation context in a separate session and retains both histories
    When a scheduled bot receives a cron event
    Then a real cron event runs with automation context in a separate session and retains both histories
