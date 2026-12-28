@behavior @backend
Feature: Lifecycle

  Scenario: Disabled and deleted jobs stop scheduling and stay stopped across backend restart
    When I disable and delete scheduled jobs then restart
    Then disabled and deleted jobs stop scheduling and stay stopped across backend restart
