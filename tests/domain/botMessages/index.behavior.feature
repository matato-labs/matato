@behavior @backend
Feature: Duplicate bot messages

  Scenario: Concurrent duplicate delegation resumes its sender once and remains queryable after restart
    When a sender submits duplicate delegations concurrently
    Then concurrent duplicate delegation resumes its sender once and remains queryable after restart
