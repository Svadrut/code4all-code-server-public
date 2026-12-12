# Lesson 12

## Vocabulary

| Word | Meaning |
| --- | --- |
| test case | An input or situation paired with an expected result |
| expected result | What should happen if the program is correct |
| actual result | What happened when the program ran |
| revision | A purposeful change based on evidence or feedback |
| limitation | A known boundary or weakness of a solution |

## Examples

### 1. Plan tests before running code

Test a task-list program with:

- Three normal tasks
- An empty task
- The same task twice
- Marking the final task complete

Write the expected result before each test. Then record the actual result.

### 2. Repair a failed test

```python
new_task = input("Add a task: ")

if new_task == "":
    print("Task cannot be blank")
else:
    tasks.append(new_task)
```

After the repair, run the empty-task test again and record the result.

## Individual practice

Complete a test-and-revise cycle for your project. Record at least four tests in sentences, make one evidence-based revision, and retest it. Prepare a two-minute presentation covering purpose, audience, a key feature, test evidence, your improvement, one limitation, and the next step.
